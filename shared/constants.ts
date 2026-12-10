export const USER_ROLES = ["citizen", "volunteer", "rescue_team", "admin"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const EMERGENCY_CATEGORIES = [
  "Flood",
  "Fire",
  "Medical",
  "Earthquake",
  "Cyclone",
  "Infrastructure Damage",
  "Other",
] as const;
export type EmergencyCategory = (typeof EMERGENCY_CATEGORIES)[number];

export const PRIORITY_LEVELS = ["Critical", "High", "Medium", "Low"] as const;
export type PriorityLevel = (typeof PRIORITY_LEVELS)[number];

// Independent Emergency Status Lifecycle
export const EMERGENCY_STATUSES = [
  "REPORTED",
  "UNDER_REVIEW",
  "TEAM_ASSIGNED",
  "TEAM_DISPATCHED",
  "TEAM_ARRIVED",
  "RESCUE_IN_PROGRESS",
  "PARTIALLY_RESCUED",
  "RESCUE_COMPLETED",
  "INCIDENT_CLOSED",
  "REJECTED",
] as const;
export type EmergencyStatus = (typeof EMERGENCY_STATUSES)[number];

// Independent Rescue Team Status Lifecycle
export const TEAM_OPERATIONAL_STATUSES = [
  "AVAILABLE",
  "ASSIGNED",
  "DISPATCHED",
  "ARRIVED",
  "RESCUE_IN_PROGRESS",
  "RESCUE_COMPLETED",
  "RETURNING",
] as const;
export type TeamOperationalStatus = (typeof TEAM_OPERATIONAL_STATUSES)[number];

// Valid emergency state transitions (admins may override with audit record)
export const EMERGENCY_TRANSITIONS: Record<EmergencyStatus, readonly EmergencyStatus[]> = {
  REPORTED: ["UNDER_REVIEW", "TEAM_ASSIGNED", "REJECTED"],
  UNDER_REVIEW: ["TEAM_ASSIGNED", "REJECTED"],
  TEAM_ASSIGNED: ["TEAM_DISPATCHED", "TEAM_ARRIVED", "RESCUE_IN_PROGRESS", "REJECTED"],
  TEAM_DISPATCHED: ["TEAM_ARRIVED", "RESCUE_IN_PROGRESS", "PARTIALLY_RESCUED"],
  TEAM_ARRIVED: ["RESCUE_IN_PROGRESS", "PARTIALLY_RESCUED", "RESCUE_COMPLETED"],
  RESCUE_IN_PROGRESS: ["PARTIALLY_RESCUED", "RESCUE_COMPLETED"],
  PARTIALLY_RESCUED: ["RESCUE_IN_PROGRESS", "RESCUE_COMPLETED"],
  RESCUE_COMPLETED: ["INCIDENT_CLOSED", "RESCUE_IN_PROGRESS"],
  INCIDENT_CLOSED: [],
  REJECTED: [],
};

// Valid rescue team state transitions
export const TEAM_TRANSITIONS: Record<TeamOperationalStatus, readonly TeamOperationalStatus[]> = {
  AVAILABLE: ["ASSIGNED"],
  ASSIGNED: ["DISPATCHED", "ARRIVED", "RESCUE_IN_PROGRESS", "AVAILABLE"],
  DISPATCHED: ["ARRIVED", "RESCUE_IN_PROGRESS"],
  ARRIVED: ["RESCUE_IN_PROGRESS", "RESCUE_COMPLETED"],
  RESCUE_IN_PROGRESS: ["RESCUE_COMPLETED"],
  RESCUE_COMPLETED: ["RETURNING", "AVAILABLE"],
  RETURNING: ["AVAILABLE"],
};

export const MEDICAL_URGENCIES = ["LOW", "MODERATE", "HIGH", "CRITICAL"] as const;
export type MedicalUrgency = (typeof MEDICAL_URGENCIES)[number];

export const MEDICAL_OPERATION_STATUSES = [
  "NONE",
  "TRIAGE_NEEDED",
  "AMBULANCE_REQUESTED",
  "HOSPITAL_ASSIGNED",
  "EN_ROUTE_TO_HOSPITAL",
  "ARRIVED_AT_HOSPITAL",
  "PATIENT_HANDOVER_CONFIRMED",
] as const;
export type MedicalOperationStatus = (typeof MEDICAL_OPERATION_STATUSES)[number];

export const CLASSIFICATION_METHODS = [
  "ai_llm",
  "rule_based",
  "admin_override",
  "vision_llm",
  "vision_demo",
  "vision_unavailable",
] as const;
export type ClassificationMethod = (typeof CLASSIFICATION_METHODS)[number];

export const TEAM_AVAILABILITY = ["available", "deployed", "unavailable"] as const;
export type TeamAvailability = (typeof TEAM_AVAILABILITY)[number];

export const VOLUNTEER_AVAILABILITY = ["available", "assigned", "offline"] as const;
export type VolunteerAvailability = (typeof VOLUNTEER_AVAILABILITY)[number];

export const ASSIGNMENT_STATUSES = [
  "ASSIGNED",
  "DISPATCHED",
  "ARRIVED",
  "RESCUE_IN_PROGRESS",
  "RESCUE_COMPLETED",
  "RETURNING",
  "CANCELLED",
] as const;
export type AssignmentStatus = (typeof ASSIGNMENT_STATUSES)[number];

export const RESOURCE_AVAILABILITY = ["available", "allocated", "depleted"] as const;
export type ResourceAvailability = (typeof RESOURCE_AVAILABILITY)[number];

export const WS_EVENTS = {
  RESCUE_PROGRESS_UPDATED: "RESCUE_PROGRESS_UPDATED",
  TEAM_STATUS_UPDATED: "TEAM_STATUS_UPDATED",
  EMERGENCY_STATUS_UPDATED: "EMERGENCY_STATUS_UPDATED",
  TEAM_LOCATION_UPDATED: "TEAM_LOCATION_UPDATED",
  TEAM_ASSIGNED: "TEAM_ASSIGNED",
  RESCUE_COMPLETED: "RESCUE_COMPLETED",
  INCIDENT_CLOSED: "INCIDENT_CLOSED",
} as const;

export function isEmergencyClosedOrDone(status: string): boolean {
  return (
    status === "RESCUE_COMPLETED" ||
    status === "INCIDENT_CLOSED" ||
    status === "REJECTED" ||
    status === "Resolved" ||
    status === "Rejected"
  );
}
