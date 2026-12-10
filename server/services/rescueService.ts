import { and, eq, ne, sql } from "drizzle-orm";
import { getDb } from "../db";
import {
  assignments,
  emergencyRequests,
  emergencyStatusHistory,
  medicalOperations,
  notifications,
  rescueTeams,
  rescueUpdates,
  users,
} from "@shared/schema";
import {
  EMERGENCY_TRANSITIONS,
  TEAM_TRANSITIONS,
  WS_EVENTS,
  type EmergencyStatus,
  type TeamOperationalStatus,
  type UserRole,
} from "@shared/constants";
import { broadcastEvent } from "./realtime";

export class HttpError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

export async function insertNotificationSafe(
  tx: any,
  params: {
    userId: number;
    emergencyId: number | null;
    message: string;
    type: string;
    dedupeKey?: string;
  }
) {
  if (params.dedupeKey) {
    const existing = await tx
      .select({ id: notifications.id })
      .from(notifications)
      .where(eq(notifications.dedupeKey, params.dedupeKey));
    if (existing.length > 0) return;
  }
  await tx.insert(notifications).values({
    userId: params.userId,
    emergencyId: params.emergencyId,
    message: params.message,
    type: params.type,
    dedupeKey: params.dedupeKey || null,
    isRead: false,
  });
}

export function sanitizeEmergencyForPublic(emg: any) {
  const { contactInfo: _hidden, ...rest } = emg;
  return rest;
}

export interface RescueProgressInput {
  emergencyId: number;
  userId: number;
  userRole: UserRole;
  assignmentId?: number;
  newlyRescued: number;
  newlyInjured: number;
  newlyMissing: number;
  teamStatus: TeamOperationalStatus;
  notes?: string;
  latitude?: number | null;
  longitude?: number | null;
  idempotencyKey?: string;
  allowAdminExceed?: boolean;
}

export async function submitRescueProgressUpdate(input: RescueProgressInput) {
  const db = await getDb();

  // Check idempotency outside/before write
  if (input.idempotencyKey) {
    const existingUpdate = await db
      .select()
      .from(rescueUpdates)
      .where(eq(rescueUpdates.idempotencyKey, input.idempotencyKey));
    if (existingUpdate.length > 0) {
      const [emg] = await db
        .select()
        .from(emergencyRequests)
        .where(eq(emergencyRequests.id, input.emergencyId));
      return {
        duplicate: true,
        update: existingUpdate[0],
        emergency: emg,
      };
    }
  }

  const txResult = await db.transaction(async (tx) => {
    const [emergency] = await tx
      .select()
      .from(emergencyRequests)
      .where(eq(emergencyRequests.id, input.emergencyId));

    if (!emergency) {
      throw new HttpError(404, "Emergency request not found.");
    }

    if (
      emergency.status === "INCIDENT_CLOSED" ||
      emergency.status === "REJECTED"
    ) {
      throw new HttpError(
        400,
        `Cannot update rescue progress on a ${emergency.status} emergency.`
      );
    }

    // Resolve assignment & team
    let assignment: typeof assignments.$inferSelect | undefined;
    let team: typeof rescueTeams.$inferSelect | undefined;

    if (input.userRole === "rescue_team") {
      const [myTeam] = await tx
        .select()
        .from(rescueTeams)
        .where(eq(rescueTeams.userId, input.userId));
      if (!myTeam) {
        throw new HttpError(403, "No rescue team profile linked to your user.");
      }
      team = myTeam;

      const teamAsgs = await tx
        .select()
        .from(assignments)
        .where(
          and(
            eq(assignments.emergencyId, input.emergencyId),
            eq(assignments.teamId, myTeam.id),
            ne(assignments.status, "CANCELLED")
          )
        );
      assignment = input.assignmentId
        ? teamAsgs.find((a) => a.id === input.assignmentId)
        : teamAsgs[0];

      if (!assignment) {
        throw new HttpError(
          403,
          "Forbidden: your rescue team is not assigned to this emergency."
        );
      }
    } else if (input.userRole === "admin") {
      if (input.assignmentId) {
        const [asg] = await tx
          .select()
          .from(assignments)
          .where(eq(assignments.id, input.assignmentId));
        assignment = asg;
        if (asg?.teamId) {
          const [t] = await tx
            .select()
            .from(rescueTeams)
            .where(eq(rescueTeams.id, asg.teamId));
          team = t;
        }
      }
    } else {
      throw new HttpError(403, "Unauthorized role for rescue progress update.");
    }

    // Validate team operational status transition
    if (assignment) {
      const currentTeamStatus = assignment.status as TeamOperationalStatus;
      const allowedNext = TEAM_TRANSITIONS[currentTeamStatus] || [];
      if (
        input.teamStatus !== currentTeamStatus &&
        input.userRole !== "admin" &&
        !allowedNext.includes(input.teamStatus)
      ) {
        throw new HttpError(
          400,
          `Invalid team status transition from ${currentTeamStatus} to ${input.teamStatus}.`
        );
      }
    }

    // Validate counts
    const newTotalRescued = emergency.rescuedCount + input.newlyRescued;
    const newTotalInjured = emergency.injuredCount + input.newlyInjured;
    const newTotalMissing = emergency.missingCount + input.newlyMissing;

    if (
      newTotalRescued > emergency.affectedPeople &&
      !(input.userRole === "admin" && input.allowAdminExceed) &&
      !emergency.reconciledByAdmin
    ) {
      throw new HttpError(
        400,
        `Rescued total (${newTotalRescued}) would exceed affected people (${emergency.affectedPeople}). Administrator reconciliation is required to adjust affected count.`
      );
    }

    const effectiveAffected =
      newTotalRescued > emergency.affectedPeople
        ? newTotalRescued
        : emergency.affectedPeople;

    const remainingCount = Math.max(effectiveAffected - newTotalRescued, 0);
    const rescueProgressPct =
      effectiveAffected > 0
        ? Math.min(100, Math.round((newTotalRescued / effectiveAffected) * 100))
        : 0;

    // 1. Insert immutable rescue update log
    const [updateRecord] = await tx
      .insert(rescueUpdates)
      .values({
        emergencyId: emergency.id,
        assignmentId: assignment?.id ?? null,
        teamId: team?.id ?? null,
        updatedBy: input.userId,
        newlyRescued: input.newlyRescued,
        newlyInjured: input.newlyInjured,
        newlyMissing: input.newlyMissing,
        teamStatus: input.teamStatus,
        notes: input.notes?.trim() || "",
        latitude: input.latitude ?? null,
        longitude: input.longitude ?? null,
        idempotencyKey: input.idempotencyKey || null,
      })
      .returning();

    // 2. Update assignment & team status + optional GPS
    if (assignment) {
      await tx
        .update(assignments)
        .set({
          status: input.teamStatus,
          rescuedByTeam: assignment.rescuedByTeam + input.newlyRescued,
          injuredByTeam: assignment.injuredByTeam + input.newlyInjured,
          missingByTeam: assignment.missingByTeam + input.newlyMissing,
          updatedAt: new Date(),
        })
        .where(eq(assignments.id, assignment.id));
    }

    let updatedTeam: typeof rescueTeams.$inferSelect | null = null;
    if (team) {
      const teamFree = input.teamStatus === "AVAILABLE";
      const teamUpdates: Partial<typeof rescueTeams.$inferInsert> = {
        operationalStatus: input.teamStatus,
        availability: teamFree ? "available" : "deployed",
        currentEmergencyId: teamFree ? null : emergency.id,
      };
      if (
        typeof input.latitude === "number" &&
        typeof input.longitude === "number"
      ) {
        teamUpdates.latitude = input.latitude;
        teamUpdates.longitude = input.longitude;
        teamUpdates.lastGpsUpdate = new Date();
      }
      const [tRes] = await tx
        .update(rescueTeams)
        .set(teamUpdates)
        .where(eq(rescueTeams.id, team.id))
        .returning();
      updatedTeam = tRes;
    }

    // 3. Evaluate emergency lifecycle across ALL assigned teams
    const allEmergencyAssignments = await tx
      .select()
      .from(assignments)
      .where(
        and(
          eq(assignments.emergencyId, emergency.id),
          ne(assignments.status, "CANCELLED")
        )
      );

    const anyTeamActive = allEmergencyAssignments.some(
      (a) =>
        a.status !== "RESCUE_COMPLETED" &&
        a.status !== "RETURNING" &&
        a.status !== "AVAILABLE"
    );

    const allTeamsDone =
      allEmergencyAssignments.length > 0 &&
      allEmergencyAssignments.every(
        (a) =>
          a.status === "RESCUE_COMPLETED" ||
          a.status === "RETURNING" ||
          a.status === "AVAILABLE"
      );

    let nextEmergencyStatus: EmergencyStatus =
      emergency.status as EmergencyStatus;

    if (
      allTeamsDone &&
      (remainingCount === 0 || input.teamStatus === "RESCUE_COMPLETED") &&
      !anyTeamActive
    ) {
      nextEmergencyStatus = "RESCUE_COMPLETED";
    } else if (newTotalRescued > 0 && remainingCount > 0) {
      nextEmergencyStatus = "PARTIALLY_RESCUED";
    } else if (
      allEmergencyAssignments.some((a) => a.status === "RESCUE_IN_PROGRESS")
    ) {
      nextEmergencyStatus = "RESCUE_IN_PROGRESS";
    } else if (allEmergencyAssignments.some((a) => a.status === "ARRIVED")) {
      nextEmergencyStatus = "TEAM_ARRIVED";
    } else if (allEmergencyAssignments.some((a) => a.status === "DISPATCHED")) {
      nextEmergencyStatus = "TEAM_DISPATCHED";
    }

    // 4. Optimistic lock update on emergencyRequests
    const [updatedEmergency] = await tx
      .update(emergencyRequests)
      .set({
        affectedPeople: effectiveAffected,
        rescuedCount: newTotalRescued,
        injuredCount: newTotalInjured,
        missingCount: newTotalMissing,
        remainingCount,
        rescueProgressPct,
        reconciledByAdmin:
          emergency.reconciledByAdmin ||
          (newTotalRescued > emergency.affectedPeople &&
            input.userRole === "admin"),
        status: nextEmergencyStatus,
        version: sql`${emergencyRequests.version} + 1`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(emergencyRequests.id, emergency.id),
          eq(emergencyRequests.version, emergency.version)
        )
      )
      .returning();

    if (!updatedEmergency) {
      throw new HttpError(
        409,
        "Concurrent update detected. Please retry with the latest emergency state."
      );
    }

    // 5. Status audit trail if status changed
    if (nextEmergencyStatus !== emergency.status) {
      await tx.insert(emergencyStatusHistory).values({
        emergencyId: emergency.id,
        previousStatus: emergency.status,
        newStatus: nextEmergencyStatus,
        changedBy: input.userId,
        reason:
          input.notes?.trim() ||
          `Updated by ${team?.teamName || "Rescue Coordinator"} (${input.teamStatus})`,
        isAdminOverride: false,
      });
    }

    // 6. Medical rescue coordination sync if injured > 0
    if (newTotalInjured > 0) {
      const [existingMed] = await tx
        .select()
        .from(medicalOperations)
        .where(eq(medicalOperations.emergencyId, emergency.id));
      if (!existingMed) {
        await tx.insert(medicalOperations).values({
          emergencyId: emergency.id,
          injuredCount: newTotalInjured,
          medicalUrgency: newTotalInjured >= 3 ? "CRITICAL" : "HIGH",
          ambulanceRequired: true,
          medicalStatus: "TRIAGE_NEEDED",
          updatedBy: input.userId,
        });
      } else {
        await tx
          .update(medicalOperations)
          .set({
            injuredCount: newTotalInjured,
            ambulanceRequired: true,
            updatedBy: input.userId,
            updatedAt: new Date(),
          })
          .where(eq(medicalOperations.id, existingMed.id));
      }
    }

    // 7. Deduplicated in-app notifications
    const admins = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.role, "admin"));

    if (input.newlyRescued > 0) {
      await insertNotificationSafe(tx, {
        userId: emergency.userId,
        emergencyId: emergency.id,
        message: `${emergency.emergencyCode}: ${input.newlyRescued} person(s) rescued (${newTotalRescued}/${effectiveAffected} total, ${remainingCount} remaining).`,
        type: "rescue_progress",
        dedupeKey: `upd-${updateRecord.id}-citizen`,
      });
      for (const a of admins) {
        await insertNotificationSafe(tx, {
          userId: a.id,
          emergencyId: emergency.id,
          message: `${emergency.emergencyCode}: ${team?.teamName || "Team"} rescued +${input.newlyRescued} (${rescueProgressPct}% complete).`,
          type: "rescue_progress",
          dedupeKey: `upd-${updateRecord.id}-admin-${a.id}`,
        });
      }
    }

    if (input.newlyInjured > 0) {
      for (const a of admins) {
        await insertNotificationSafe(tx, {
          userId: a.id,
          emergencyId: emergency.id,
          message: `Medical assistance required for ${emergency.emergencyCode}: ${newTotalInjured} injured reported.`,
          type: "medical_alert",
          dedupeKey: `med-${updateRecord.id}-admin-${a.id}`,
        });
      }
    }

    if (nextEmergencyStatus !== emergency.status) {
      await insertNotificationSafe(tx, {
        userId: emergency.userId,
        emergencyId: emergency.id,
        message: `Emergency ${emergency.emergencyCode} status changed to ${nextEmergencyStatus}.`,
        type: "status_update",
        dedupeKey: `emg-${emergency.id}-status-${nextEmergencyStatus}-v${updatedEmergency.version}`,
      });
    }

    return {
      duplicate: false,
      update: updateRecord,
      emergency: updatedEmergency,
      team: updatedTeam,
      previousStatus: emergency.status,
      nextEmergencyStatus,
      gpsUpdated:
        typeof input.latitude === "number" && typeof input.longitude === "number",
    };
  });

  if (!txResult.duplicate) {
    const publicEmg = sanitizeEmergencyForPublic(txResult.emergency);

    broadcastEvent(
      WS_EVENTS.RESCUE_PROGRESS_UPDATED,
      {
        emergency: publicEmg,
        update: txResult.update,
      },
      { emergencyId: txResult.emergency.id }
    );

    // Also notify public map listeners with sanitized summary
    broadcastEvent(WS_EVENTS.RESCUE_PROGRESS_UPDATED, {
      emergency: publicEmg,
      publicMapSync: true,
    });

    if (txResult.team) {
      broadcastEvent(WS_EVENTS.TEAM_STATUS_UPDATED, {
        team: txResult.team,
        emergencyId: txResult.emergency.id,
      });
      if (txResult.gpsUpdated) {
        broadcastEvent(WS_EVENTS.TEAM_LOCATION_UPDATED, {
          teamId: txResult.team.id,
          teamName: txResult.team.teamName,
          latitude: txResult.team.latitude,
          longitude: txResult.team.longitude,
          lastGpsUpdate: txResult.team.lastGpsUpdate,
        });
      }
    }

    if (txResult.previousStatus !== txResult.nextEmergencyStatus) {
      broadcastEvent(WS_EVENTS.EMERGENCY_STATUS_UPDATED, {
        emergencyId: txResult.emergency.id,
        emergency: publicEmg,
        previousStatus: txResult.previousStatus,
        newStatus: txResult.nextEmergencyStatus,
      });

      if (txResult.nextEmergencyStatus === "RESCUE_COMPLETED") {
        broadcastEvent(WS_EVENTS.RESCUE_COMPLETED, {
          emergency: publicEmg,
        });
      }
    }
  }

  return txResult;
}

export function isValidEmergencyTransition(
  fromStatus: EmergencyStatus,
  toStatus: EmergencyStatus
): boolean {
  if (fromStatus === toStatus) return true;
  const allowed = EMERGENCY_TRANSITIONS[fromStatus] || [];
  return allowed.includes(toStatus);
}
