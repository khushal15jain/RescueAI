import type {
  UserRole,
  EmergencyCategory,
  PriorityLevel,
  EmergencyStatus,
  ClassificationMethod,
  TeamAvailability,
  TeamOperationalStatus,
  VolunteerAvailability,
  AssignmentStatus,
  MedicalOperationStatus,
  MedicalUrgency,
} from "@shared/constants";

export interface User {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  phone: string;
  isDemo: boolean;
  createdAt: string;
}

export interface VolunteerProfile {
  id: number;
  userId: number;
  skills: string;
  availability: VolunteerAvailability;
  location: string;
  latitude: number | null;
  longitude: number | null;
  locationConsent: boolean;
  isDemo: boolean;
  name?: string;
  email?: string;
  phone?: string;
}

export interface RescueTeam {
  id: number;
  userId: number | null;
  teamName: string;
  leaderName: string;
  contact: string;
  latitude: number;
  longitude: number;
  capacity: number;
  skills: string;
  availability: TeamAvailability;
  operationalStatus: TeamOperationalStatus;
  lastGpsUpdate: string | null;
  currentEmergencyId: number | null;
  assignedEmergencyCode?: string | null;
  assignedEmergencyProgressPct?: number | null;
  isDemo: boolean;
  distanceKm?: number;
  skillMatch?: boolean;
  capacityOk?: boolean;
  suitabilityScore?: number;
}

export interface Shelter {
  id: number;
  shelterName: string;
  address: string;
  latitude: number;
  longitude: number;
  capacity: number;
  availableCapacity: number;
  isDemo: boolean;
  distanceKm?: number;
}

export interface ResourceItem {
  id: number;
  resourceName: string;
  resourceType: string;
  quantity: number;
  location: string;
  latitude: number | null;
  longitude: number | null;
  availability: "available" | "allocated" | "depleted";
  isDemo: boolean;
}

export interface AiAnalysisRecord {
  id: number;
  emergencyId: number | null;
  analysisType: string;
  category: string;
  priority: string;
  affectedPeople: number | null;
  medicalRequired: boolean;
  keywords: string[] | string;
  explanation: string;
  classificationMethod: ClassificationMethod;
  imageUrl?: string | null;
  visionLabels?: string | null;
  reviewedByAdmin: boolean;
  createdAt: string;
}

export interface RescueUpdateRecord {
  id: number;
  emergencyId: number;
  assignmentId: number | null;
  teamId: number | null;
  teamName?: string;
  updatedBy: number;
  newlyRescued: number;
  newlyInjured: number;
  newlyMissing: number;
  teamStatus: TeamOperationalStatus;
  notes: string;
  latitude: number | null;
  longitude: number | null;
  createdAt: string;
}

export interface StatusHistoryRecord {
  id: number;
  emergencyId: number;
  previousStatus: string | null;
  newStatus: string;
  changedBy: number | null;
  reason: string;
  isAdminOverride: boolean;
  createdAt: string;
}

export interface MedicalOperationRecord {
  id: number;
  emergencyId: number;
  injuredCount: number;
  medicalUrgency: MedicalUrgency;
  ambulanceRequired: boolean;
  hospitalName: string;
  hospitalAddress: string;
  medicalStatus: MedicalOperationStatus;
  handoverConfirmed: boolean;
  handoverConfirmedAt: string | null;
  notes: string;
  updatedAt: string;
}

export interface EmergencyRequest {
  id: number;
  emergencyCode: string;
  userId: number;
  category: EmergencyCategory;
  description: string;
  priority: PriorityLevel;
  classificationMethod: ClassificationMethod;
  affectedPeople: number;
  rescuedCount: number;
  injuredCount: number;
  missingCount: number;
  remainingCount: number;
  rescueProgressPct: number;
  reconciledByAdmin: boolean;
  version: number;
  contactInfo: string;
  latitude: number;
  longitude: number;
  address: string;
  imageUrl: string | null;
  status: EmergencyStatus;
  reportedAt: string;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
  aiAnalysis?: AiAnalysisRecord | null;
  assignedTeamName?: string | null;
  assignedTeamNames?: string[];
}

export interface AssignmentRecord {
  id: number;
  emergencyId: number;
  teamId: number | null;
  volunteerId: number | null;
  assignedBy: number;
  assignedAt: string;
  updatedAt?: string;
  status: AssignmentStatus;
  rescuedByTeam: number;
  injuredByTeam: number;
  missingByTeam: number;
  notes: string;
  isDemo: boolean;
  emergency?: EmergencyRequest | null;
  team?: RescueTeam | null;
  volunteer?: { id: number; name: string } | null;
  rescueUpdates?: RescueUpdateRecord[];
}

export interface NotificationItem {
  id: number;
  userId: number;
  emergencyId: number | null;
  message: string;
  type: string;
  isRead: boolean;
  createdAt: string;
}

export async function apiFetch<T = any>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const isFormData = options.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };
  if (!isFormData && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: "include",
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}
