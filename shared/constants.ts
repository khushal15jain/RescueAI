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

export const EMERGENCY_STATUSES = [
  "Submitted",
  "Under Review",
  "Assigned",
  "Rescue in Progress",
  "Resolved",
  "Rejected",
] as const;
export type EmergencyStatus = (typeof EMERGENCY_STATUSES)[number];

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
  "Assigned",
  "En Route",
  "On Site",
  "Completed",
  "Cancelled",
] as const;
export type AssignmentStatus = (typeof ASSIGNMENT_STATUSES)[number];

export const RESOURCE_AVAILABILITY = ["available", "allocated", "depleted"] as const;
export type ResourceAvailability = (typeof RESOURCE_AVAILABILITY)[number];
