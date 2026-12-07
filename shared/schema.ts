import {
  pgTable,
  serial,
  text,
  integer,
  doublePrecision,
  boolean,
  timestamp,
  index,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

export const users = pgTable(
  "users",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    passwordHash: text("password_hash").notNull(),
    role: text("role").notNull().default("citizen"),
    phone: text("phone").notNull().default(""),
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("users_email_idx").on(table.email),
    index("users_role_idx").on(table.role),
  ]
);

export const emergencyRequests = pgTable(
  "emergency_requests",
  {
    id: serial("id").primaryKey(),
    emergencyCode: text("emergency_code").notNull().unique(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    category: text("category").notNull(),
    description: text("description").notNull(),
    priority: text("priority").notNull().default("Medium"),
    classificationMethod: text("classification_method")
      .notNull()
      .default("rule_based"),
    affectedPeople: integer("affected_people").notNull().default(1),
    contactInfo: text("contact_info").notNull().default(""),
    latitude: doublePrecision("latitude").notNull(),
    longitude: doublePrecision("longitude").notNull(),
    address: text("address").notNull(),
    imageUrl: text("image_url"),
    status: text("status").notNull().default("Submitted"),
    reportedAt: timestamp("reported_at").notNull().defaultNow(),
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("emergencies_user_idx").on(table.userId),
    index("emergencies_status_idx").on(table.status),
    index("emergencies_priority_idx").on(table.priority),
    index("emergencies_category_idx").on(table.category),
  ]
);

export const rescueTeams = pgTable(
  "rescue_teams",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    teamName: text("team_name").notNull(),
    leaderName: text("leader_name").notNull(),
    contact: text("contact").notNull(),
    latitude: doublePrecision("latitude").notNull(),
    longitude: doublePrecision("longitude").notNull(),
    capacity: integer("capacity").notNull().default(10),
    skills: text("skills").notNull(),
    availability: text("availability").notNull().default("available"),
    isDemo: boolean("is_demo").notNull().default(false),
  },
  (table) => [
    index("rescue_teams_availability_idx").on(table.availability),
    index("rescue_teams_user_idx").on(table.userId),
  ]
);

export const volunteers = pgTable(
  "volunteers",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    skills: text("skills").notNull().default("First Aid, Evacuation Support"),
    availability: text("availability").notNull().default("available"),
    location: text("location").notNull().default("Not specified"),
    latitude: doublePrecision("latitude"),
    longitude: doublePrecision("longitude"),
    locationConsent: boolean("location_consent").notNull().default(false),
    isDemo: boolean("is_demo").notNull().default(false),
  },
  (table) => [
    index("volunteers_user_idx").on(table.userId),
    index("volunteers_availability_idx").on(table.availability),
  ]
);

export const shelters = pgTable("shelters", {
  id: serial("id").primaryKey(),
  shelterName: text("shelter_name").notNull(),
  address: text("address").notNull(),
  latitude: doublePrecision("latitude").notNull(),
  longitude: doublePrecision("longitude").notNull(),
  capacity: integer("capacity").notNull().default(100),
  availableCapacity: integer("available_capacity").notNull().default(100),
  isDemo: boolean("is_demo").notNull().default(false),
});

export const resources = pgTable("resources", {
  id: serial("id").primaryKey(),
  resourceName: text("resource_name").notNull(),
  resourceType: text("resource_type").notNull(),
  quantity: integer("quantity").notNull().default(1),
  location: text("location").notNull(),
  latitude: doublePrecision("latitude"),
  longitude: doublePrecision("longitude"),
  availability: text("availability").notNull().default("available"),
  isDemo: boolean("is_demo").notNull().default(false),
});

export const assignments = pgTable(
  "assignments",
  {
    id: serial("id").primaryKey(),
    emergencyId: integer("emergency_id")
      .notNull()
      .references(() => emergencyRequests.id, { onDelete: "cascade" }),
    teamId: integer("team_id").references(() => rescueTeams.id, {
      onDelete: "set null",
    }),
    volunteerId: integer("volunteer_id").references(() => volunteers.id, {
      onDelete: "set null",
    }),
    assignedBy: integer("assigned_by")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    assignedAt: timestamp("assigned_at").notNull().defaultNow(),
    status: text("status").notNull().default("Assigned"),
    notes: text("notes").notNull().default(""),
    isDemo: boolean("is_demo").notNull().default(false),
  },
  (table) => [
    index("assignments_emergency_idx").on(table.emergencyId),
    index("assignments_team_idx").on(table.teamId),
    index("assignments_volunteer_idx").on(table.volunteerId),
  ]
);

export const aiAnalysis = pgTable(
  "ai_analysis",
  {
    id: serial("id").primaryKey(),
    emergencyId: integer("emergency_id").references(
      () => emergencyRequests.id,
      { onDelete: "cascade" }
    ),
    analysisType: text("analysis_type")
      .notNull()
      .default("text_classification"),
    category: text("category").notNull(),
    priority: text("priority").notNull(),
    affectedPeople: integer("affected_people"),
    medicalRequired: boolean("medical_required").notNull().default(false),
    keywords: text("keywords").notNull().default("[]"),
    explanation: text("explanation").notNull(),
    classificationMethod: text("classification_method").notNull(),
    imageUrl: text("image_url"),
    visionLabels: text("vision_labels"),
    reviewedByAdmin: boolean("reviewed_by_admin").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [index("ai_analysis_emergency_idx").on(table.emergencyId)]
);

export const notifications = pgTable(
  "notifications",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    emergencyId: integer("emergency_id").references(
      () => emergencyRequests.id,
      { onDelete: "set null" }
    ),
    message: text("message").notNull(),
    type: text("type").notNull().default("info"),
    isRead: boolean("is_read").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("notifications_user_idx").on(table.userId),
    index("notifications_read_idx").on(table.isRead),
  ]
);

// Drizzle ORM Relations
export const usersRelations = relations(users, ({ many }) => ({
  emergencies: many(emergencyRequests),
  notifications: many(notifications),
}));

export const emergencyRelations = relations(
  emergencyRequests,
  ({ one, many }) => ({
    reporter: one(users, {
      fields: [emergencyRequests.userId],
      references: [users.id],
    }),
    assignments: many(assignments),
    aiAnalyses: many(aiAnalysis),
  })
);

export const assignmentsRelations = relations(assignments, ({ one }) => ({
  emergency: one(emergencyRequests, {
    fields: [assignments.emergencyId],
    references: [emergencyRequests.id],
  }),
  team: one(rescueTeams, {
    fields: [assignments.teamId],
    references: [rescueTeams.id],
  }),
  volunteer: one(volunteers, {
    fields: [assignments.volunteerId],
    references: [volunteers.id],
  }),
  assigner: one(users, {
    fields: [assignments.assignedBy],
    references: [users.id],
  }),
}));

export const volunteersRelations = relations(volunteers, ({ one }) => ({
  user: one(users, {
    fields: [volunteers.userId],
    references: [users.id],
  }),
}));

export const rescueTeamsRelations = relations(rescueTeams, ({ one }) => ({
  user: one(users, {
    fields: [rescueTeams.userId],
    references: [users.id],
  }),
}));
