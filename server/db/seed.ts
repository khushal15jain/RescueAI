import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { getDb } from "./index";
import {
  users,
  emergencyRequests,
  rescueTeams,
  volunteers,
  shelters,
  resources,
  assignments,
  aiAnalysis,
  notifications,
} from "@shared/schema";

export async function ensureAdminUser() {
  const db = await getDb();
  const isProd = process.env.NODE_ENV === "production";

  const adminEmail =
    process.env.ADMIN_EMAIL?.trim() ||
    (isProd ? "" : "admin@rescuegrid.local");
  const adminPassword =
    process.env.ADMIN_PASSWORD?.trim() || (isProd ? "" : "Admin@12345!");
  const adminName =
    process.env.ADMIN_NAME?.trim() || "System Administrator";
  const adminPhone = process.env.ADMIN_PHONE?.trim() || "+1-555-0100";

  if (!adminEmail || !adminPassword) {
    console.warn(
      "[SEED] ADMIN_EMAIL or ADMIN_PASSWORD not set in production; skipping initial admin creation."
    );
    return null;
  }

  const existing = await db
    .select()
    .from(users)
    .where(eq(users.email, adminEmail.toLowerCase()));

  if (existing.length > 0) {
    return existing[0];
  }

  const passwordHash = await bcrypt.hash(adminPassword, 10);
  const [created] = await db
    .insert(users)
    .values({
      name: adminName,
      email: adminEmail.toLowerCase(),
      passwordHash,
      role: "admin",
      phone: adminPhone,
      isDemo: false,
    })
    .returning();

  console.log(`[SEED] Created initial administrator account: ${created.email}`);
  return created;
}

export async function seedDemoData(options: { resetDemoOnly?: boolean } = {}) {
  const db = await getDb();
  const admin = await ensureAdminUser();

  if (options.resetDemoOnly) {
    // Delete only demo records in reverse foreign-key order
    await db.delete(assignments).where(eq(assignments.isDemo, true));
    await db.delete(emergencyRequests).where(eq(emergencyRequests.isDemo, true));
    await db.delete(volunteers).where(eq(volunteers.isDemo, true));
    await db.delete(rescueTeams).where(eq(rescueTeams.isDemo, true));
    await db.delete(shelters).where(eq(shelters.isDemo, true));
    await db.delete(resources).where(eq(resources.isDemo, true));
    await db.delete(users).where(eq(users.isDemo, true));
  } else {
    const existingDemo = await db
      .select()
      .from(emergencyRequests)
      .where(eq(emergencyRequests.isDemo, true));
    if (existingDemo.length > 0) {
      return { seeded: false, message: "Demo data already present." };
    }
  }

  const demoPassHash = await bcrypt.hash("Demo@12345", 10);

  // Create demo users across roles (fictional identities)
  const demoUsers = await db
    .insert(users)
    .values([
      {
        name: "Aarav Sharma (DEMO)",
        email: "citizen.demo@rescuegrid.local",
        passwordHash: demoPassHash,
        role: "citizen",
        phone: "+91-90000-00001",
        isDemo: true,
      },
      {
        name: "Priya Reddy (DEMO)",
        email: "volunteer1.demo@rescuegrid.local",
        passwordHash: demoPassHash,
        role: "volunteer",
        phone: "+91-90000-00002",
        isDemo: true,
      },
      {
        name: "Vikram Nair (DEMO)",
        email: "volunteer2.demo@rescuegrid.local",
        passwordHash: demoPassHash,
        role: "volunteer",
        phone: "+91-90000-00003",
        isDemo: true,
      },
      {
        name: "Sneha Rao (DEMO)",
        email: "volunteer3.demo@rescuegrid.local",
        passwordHash: demoPassHash,
        role: "volunteer",
        phone: "+91-90000-00004",
        isDemo: true,
      },
      {
        name: "Kiran Kumar (DEMO)",
        email: "volunteer4.demo@rescuegrid.local",
        passwordHash: demoPassHash,
        role: "volunteer",
        phone: "+91-90000-00005",
        isDemo: true,
      },
      {
        name: "Meera Devi (DEMO)",
        email: "volunteer5.demo@rescuegrid.local",
        passwordHash: demoPassHash,
        role: "volunteer",
        phone: "+91-90000-00006",
        isDemo: true,
      },
      {
        name: "Cmdr. Rajesh Verma (DEMO)",
        email: "team.demo@rescuegrid.local",
        passwordHash: demoPassHash,
        role: "rescue_team",
        phone: "+91-90000-00007",
        isDemo: true,
      },
    ])
    .returning();

  const citizenUser = demoUsers[0];
  const teamUser = demoUsers[6];

  // 5 Demo Volunteers (centered around Vijayawada / Krishna River Demo Zone)
  const insertedVolunteers = await db
    .insert(volunteers)
    .values([
      {
        userId: demoUsers[1].id,
        skills: "First Aid, Multilingual (Telugu/English), Boat Support",
        availability: "available",
        location: "Bhavanipuram Demo Sector",
        latitude: 16.5162,
        longitude: 80.6015,
        locationConsent: true,
        isDemo: true,
      },
      {
        userId: demoUsers[2].id,
        skills: "Search & Rescue, Trauma First Aid, Radio Ops",
        availability: "assigned",
        location: "Benz Circle Demo Hub",
        latitude: 16.4971,
        longitude: 80.6545,
        locationConsent: true,
        isDemo: true,
      },
      {
        userId: demoUsers[3].id,
        skills: "Medical Triage, Pediatric Care, Shelter Logistics",
        availability: "available",
        location: "Patamata Demo Zone",
        latitude: 16.4945,
        longitude: 80.6682,
        locationConsent: true,
        isDemo: true,
      },
      {
        userId: demoUsers[4].id,
        skills: "Heavy Lifting, Debris Clearing, Generator Setup",
        availability: "available",
        location: "Gunadala Demo Sector",
        latitude: 16.5234,
        longitude: 80.6481,
        locationConsent: false,
        isDemo: true,
      },
      {
        userId: demoUsers[5].id,
        skills: "Food Distribution, Community Outreach, Telugu Translation",
        availability: "offline",
        location: "Kanuru Demo Zone",
        latitude: 16.4892,
        longitude: 80.6889,
        locationConsent: true,
        isDemo: true,
      },
    ])
    .returning();

  // 5 Demo Rescue Teams
  const insertedTeams = await db
    .insert(rescueTeams)
    .values([
      {
        userId: teamUser.id,
        teamName: "[DEMO] SwiftWater Alpha Unit",
        leaderName: "Cmdr. Rajesh Verma",
        contact: "+91-90000-10001",
        latitude: 16.5083,
        longitude: 80.6214,
        capacity: 15,
        skills: "Flood, Swift Water Boat Rescue, Cyclone, Medical",
        availability: "deployed",
        operationalStatus: "DISPATCHED",
        isDemo: true,
      },
      {
        userId: null,
        teamName: "[DEMO] BlazeGuard Fire & Hazmat",
        leaderName: "Capt. Ananya Iyer",
        contact: "+91-90000-10002",
        latitude: 16.5198,
        longitude: 80.6412,
        capacity: 12,
        skills: "Fire, Infrastructure Damage, Hazmat Containment",
        availability: "deployed",
        operationalStatus: "RESCUE_IN_PROGRESS",
        isDemo: true,
      },
      {
        userId: null,
        teamName: "[DEMO] MediAir Rapid Ambulance",
        leaderName: "Dr. Suresh Babu",
        contact: "+91-90000-10003",
        latitude: 16.5021,
        longitude: 80.6489,
        capacity: 8,
        skills: "Medical, Trauma ICU, Cardiac & Oxygen Support",
        availability: "available",
        operationalStatus: "AVAILABLE",
        isDemo: true,
      },
      {
        userId: null,
        teamName: "[DEMO] TerraStruct Urban SAR",
        leaderName: "Eng. Farhan Ali",
        contact: "+91-90000-10004",
        latitude: 16.4864,
        longitude: 80.6355,
        capacity: 20,
        skills: "Earthquake, Infrastructure Damage, Structural Shoring",
        availability: "available",
        operationalStatus: "AVAILABLE",
        isDemo: true,
      },
      {
        userId: null,
        teamName: "[DEMO] Coastal Relief Delta",
        leaderName: "Lt. Kavitha Menon",
        contact: "+91-90000-10005",
        latitude: 16.4732,
        longitude: 80.6742,
        capacity: 14,
        skills: "Cyclone, Flood, Evacuation, Other",
        availability: "unavailable",
        operationalStatus: "AVAILABLE",
        isDemo: true,
      },
    ])
    .returning();

  // 5 Demo Shelters
  await db.insert(shelters).values([
    {
      shelterName: "[DEMO] Krishna Riverfront Relief Center",
      address: "Plot 12, Bhavanipuram Main Rd (Demo Location)",
      latitude: 16.5141,
      longitude: 80.6062,
      capacity: 250,
      availableCapacity: 145,
      isDemo: true,
    },
    {
      shelterName: "[DEMO] Indira Gandhi Municipal Stadium Shelter",
      address: "MG Road, Labbipet (Demo Location)",
      latitude: 16.5015,
      longitude: 80.6391,
      capacity: 500,
      availableCapacity: 320,
      isDemo: true,
    },
    {
      shelterName: "[DEMO] Patamata Community High School",
      address: "Patamata Lanka Rd (Demo Location)",
      latitude: 16.4912,
      longitude: 80.6654,
      capacity: 180,
      availableCapacity: 62,
      isDemo: true,
    },
    {
      shelterName: "[DEMO] Gunadala Medical & Evacuation Hub",
      address: "Eluru Rd, Gunadala (Demo Location)",
      latitude: 16.5261,
      longitude: 80.6531,
      capacity: 120,
      availableCapacity: 94,
      isDemo: true,
    },
    {
      shelterName: "[DEMO] Kanuru Cyclone Safe House",
      address: "100ft Ring Rd, Kanuru (Demo Location)",
      latitude: 16.4848,
      longitude: 80.6921,
      capacity: 300,
      availableCapacity: 210,
      isDemo: true,
    },
  ]);

  // Demo Resources
  await db.insert(resources).values([
    {
      resourceName: "Inflatable Rescue Boats (Motorized)",
      resourceType: "Watercraft",
      quantity: 6,
      location: "Bhavanipuram Depot (Demo)",
      latitude: 16.513,
      longitude: 80.609,
      availability: "available",
      isDemo: true,
    },
    {
      resourceName: "Portable Diesel Generators (15kVA)",
      resourceType: "Power",
      quantity: 4,
      location: "Benz Circle Hub (Demo)",
      latitude: 16.498,
      longitude: 80.654,
      availability: "available",
      isDemo: true,
    },
    {
      resourceName: "Emergency Trauma & Oxygen Kits",
      resourceType: "Medical",
      quantity: 25,
      location: "Labbipet Medical Store (Demo)",
      latitude: 16.502,
      longitude: 80.641,
      availability: "available",
      isDemo: true,
    },
    {
      resourceName: "Hydraulic Concrete Cutters",
      resourceType: "SAR Equipment",
      quantity: 3,
      location: "Gunadala Yard (Demo)",
      latitude: 16.524,
      longitude: 80.649,
      availability: "allocated",
      isDemo: true,
    },
    {
      resourceName: "Clean Water Tankers (5000L)",
      resourceType: "Water & Rations",
      quantity: 5,
      location: "Patamata Station (Demo)",
      latitude: 16.493,
      longitude: 80.669,
      availability: "available",
      isDemo: true,
    },
  ]);

  // 10 Sample Emergency Requests (all clearly marked DEMO DATA)
  const demoEmergenciesData = [
    {
      emergencyCode: "DEMO-EMG-1001",
      userId: citizenUser.id,
      category: "Flood",
      description:
        "[DEMO DATA] My house is flooded up to the first floor and 5 people including two elderly residents are trapped on the roof.",
      priority: "Critical",
      classificationMethod: "rule_based",
      affectedPeople: 5,
      contactInfo: "+91-90000-00001",
      latitude: 16.5112,
      longitude: 80.6145,
      address: "Krishnalanka Riverbank Ward 4 (Demo Location)",
      status: "TEAM_DISPATCHED",
      keywords: ["flooded", "trapped", "roof", "elderly"],
      explanation:
        "Rule-based classification: Critical priority triggered by 'trapped on roof' and rising floodwater affecting 5 people.",
      medicalRequired: false,
    },
    {
      emergencyCode: "DEMO-EMG-1002",
      userId: citizenUser.id,
      category: "Fire",
      description:
        "[DEMO DATA] Short circuit caused a warehouse fire near Auto Nagar. Smoke spreading rapidly; 3 workers report breathing difficulty.",
      priority: "Critical",
      classificationMethod: "rule_based",
      affectedPeople: 3,
      contactInfo: "+91-90000-20002",
      latitude: 16.4988,
      longitude: 80.6782,
      address: "Auto Nagar Industrial Estate Block B (Demo Location)",
      status: "RESCUE_IN_PROGRESS",
      keywords: ["fire", "smoke", "breathing"],
      explanation:
        "Rule-based classification: Critical priority due to active fire spreading and respiratory distress for 3 individuals.",
      medicalRequired: true,
    },
    {
      emergencyCode: "DEMO-EMG-1003",
      userId: citizenUser.id,
      category: "Medical",
      description:
        "[DEMO DATA] Elderly patient requires urgent oxygen cylinder replacement after power outage in apartment complex.",
      priority: "High",
      classificationMethod: "rule_based",
      affectedPeople: 1,
      contactInfo: "+91-90000-20003",
      latitude: 16.5056,
      longitude: 80.6423,
      address: "Governorpet Lane 3 (Demo Location)",
      status: "UNDER_REVIEW",
      keywords: ["oxygen", "urgent", "elderly"],
      explanation:
        "Rule-based classification: High priority medical dependency involving oxygen support during power failure.",
      medicalRequired: true,
    },
    {
      emergencyCode: "DEMO-EMG-1004",
      userId: citizenUser.id,
      category: "Earthquake",
      description:
        "[DEMO DATA] Partial wall collapse in old three-story hostel building following tremor; 8 students evacuated, 2 possibly stuck in stairwell.",
      priority: "Critical",
      classificationMethod: "rule_based",
      affectedPeople: 10,
      contactInfo: "+91-90000-20004",
      latitude: 16.5218,
      longitude: 80.6311,
      address: "Satyannarayanapuram Cross Rd (Demo Location)",
      status: "REPORTED",
      keywords: ["collapse", "tremor", "stuck"],
      explanation:
        "Rule-based classification: Critical structural collapse indicator with people potentially trapped.",
      medicalRequired: true,
    },
    {
      emergencyCode: "DEMO-EMG-1005",
      userId: citizenUser.id,
      category: "Cyclone",
      description:
        "[DEMO DATA] Severe cyclone gusts tore tin roofs off 4 temporary shelters; 14 people need relocation to safe shelter before nightfall.",
      priority: "High",
      classificationMethod: "rule_based",
      affectedPeople: 14,
      contactInfo: "+91-90000-20005",
      latitude: 16.4795,
      longitude: 80.6845,
      address: "Poranki Coastal Road (Demo Location)",
      status: "REPORTED",
      keywords: ["cyclone", "relocation", "shelter"],
      explanation:
        "Rule-based classification: High priority severe weather displacement affecting 14 residents.",
      medicalRequired: false,
    },
    {
      emergencyCode: "DEMO-EMG-1006",
      userId: citizenUser.id,
      category: "Infrastructure Damage",
      description:
        "[DEMO DATA] Fallen electric pole and snapped live cable blocking main ambulance access route near Benz Circle.",
      priority: "High",
      classificationMethod: "rule_based",
      affectedPeople: 4,
      contactInfo: "+91-90000-20006",
      latitude: 16.4968,
      longitude: 80.6552,
      address: "Benz Circle Flyover North Ramp (Demo Location)",
      status: "UNDER_REVIEW",
      keywords: ["electric", "live cable", "blocking"],
      explanation:
        "Rule-based classification: High hazard electrical infrastructure damage obstructing emergency corridor.",
      medicalRequired: false,
    },
    {
      emergencyCode: "DEMO-EMG-1007",
      userId: citizenUser.id,
      category: "Flood",
      description:
        "[DEMO DATA] Knee-deep waterlogging in residential lane; family of 4 requests drinking water and dry food packets.",
      priority: "Medium",
      classificationMethod: "rule_based",
      affectedPeople: 4,
      contactInfo: "+91-90000-20007",
      latitude: 16.4892,
      longitude: 80.6489,
      address: "Moghalrajpuram Colony (Demo Location)",
      status: "REPORTED",
      keywords: ["waterlogging", "drinking water"],
      explanation:
        "Rule-based classification: Medium priority localized waterlogging with supply request for 4 people.",
      medicalRequired: false,
    },
    {
      emergencyCode: "DEMO-EMG-1008",
      userId: citizenUser.id,
      category: "Medical",
      description:
        "[DEMO DATA] Minor injuries from slipping on wet stairs at relief camp; 2 individuals need antiseptic dressing.",
      priority: "Low",
      classificationMethod: "rule_based",
      affectedPeople: 2,
      contactInfo: "+91-90000-20008",
      latitude: 16.5151,
      longitude: 80.6075,
      address: "Bhavanipuram School Gate (Demo Location)",
      status: "RESCUE_COMPLETED",
      rescuedCount: 2,
      keywords: ["minor injuries", "dressing"],
      explanation:
        "Rule-based classification: Low priority non-life-threatening minor injury assistance.",
      medicalRequired: true,
    },
    {
      emergencyCode: "DEMO-EMG-1009",
      userId: citizenUser.id,
      category: "Infrastructure Damage",
      description:
        "[DEMO DATA] Uprooted neem tree blocking secondary street; no injuries reported, traffic diverted.",
      priority: "Low",
      classificationMethod: "rule_based",
      affectedPeople: 1,
      contactInfo: "+91-90000-20009",
      latitude: 16.5295,
      longitude: 80.6612,
      address: "Ramavarappadu Inner Ring (Demo Location)",
      status: "INCIDENT_CLOSED",
      rescuedCount: 1,
      keywords: ["uprooted tree", "blocking"],
      explanation:
        "Rule-based classification: Low priority road obstruction with no reported casualties.",
      medicalRequired: false,
    },
    {
      emergencyCode: "DEMO-EMG-1010",
      userId: citizenUser.id,
      category: "Flood",
      description:
        "[DEMO DATA] Drainage canal overflow entering ground-floor clinic; medical supplies need shifting to upper floor.",
      priority: "Medium",
      classificationMethod: "rule_based",
      affectedPeople: 6,
      contactInfo: "+91-90000-20010",
      latitude: 16.5065,
      longitude: 80.6641,
      address: "Tikkle Road Clinic Lane (Demo Location)",
      status: "TEAM_ASSIGNED",
      keywords: ["overflow", "clinic", "supplies"],
      explanation:
        "Rule-based classification: Medium priority flood risk to local clinic operations.",
      medicalRequired: true,
    },
  ];

  const insertedEmergencies = [];
  for (const item of demoEmergenciesData) {
    const rescued = (item as any).rescuedCount ?? 0;
    const remaining = Math.max(item.affectedPeople - rescued, 0);
    const pct =
      item.affectedPeople > 0
        ? Math.min(100, Math.round((rescued / item.affectedPeople) * 100))
        : 0;

    const [inserted] = await db
      .insert(emergencyRequests)
      .values({
        emergencyCode: item.emergencyCode,
        userId: item.userId,
        category: item.category,
        description: item.description,
        priority: item.priority,
        classificationMethod: item.classificationMethod,
        affectedPeople: item.affectedPeople,
        rescuedCount: rescued,
        injuredCount: 0,
        missingCount: 0,
        remainingCount: remaining,
        rescueProgressPct: pct,
        contactInfo: item.contactInfo,
        latitude: item.latitude,
        longitude: item.longitude,
        address: item.address,
        status: item.status,
        isDemo: true,
      })
      .returning();

    insertedEmergencies.push(inserted);

    await db.insert(aiAnalysis).values({
      emergencyId: inserted.id,
      analysisType: "text_classification",
      category: item.category,
      priority: item.priority,
      affectedPeople: item.affectedPeople,
      medicalRequired: item.medicalRequired,
      keywords: JSON.stringify(item.keywords),
      explanation: item.explanation,
      classificationMethod: item.classificationMethod,
      reviewedByAdmin: item.status !== "REPORTED",
    });
  }

  // Example Assignments
  const assignerId = admin?.id ?? citizenUser.id;
  await db.insert(assignments).values([
    {
      emergencyId: insertedEmergencies[0].id, // DEMO-EMG-1001 Flood
      teamId: insertedTeams[0].id, // SwiftWater Alpha Unit
      volunteerId: insertedVolunteers[0].id,
      assignedBy: assignerId,
      status: "DISPATCHED",
      notes: "[DEMO DATA] Boat rescue unit dispatched to Krishnalanka Ward 4.",
      isDemo: true,
    },
    {
      emergencyId: insertedEmergencies[1].id, // DEMO-EMG-1002 Fire
      teamId: insertedTeams[1].id, // BlazeGuard
      assignedBy: assignerId,
      status: "RESCUE_IN_PROGRESS",
      notes: "[DEMO DATA] Fire containment and smoke evacuation underway.",
      isDemo: true,
    },
    {
      emergencyId: insertedEmergencies[9].id, // DEMO-EMG-1010 Clinic flood
      teamId: insertedTeams[0].id,
      volunteerId: insertedVolunteers[1].id,
      assignedBy: assignerId,
      status: "ASSIGNED",
      notes: "[DEMO DATA] Assisting clinic supply relocation.",
      isDemo: true,
    },
  ]);

  await db.insert(notifications).values([
    {
      userId: citizenUser.id,
      emergencyId: insertedEmergencies[0].id,
      message:
        "[DEMO DATA] Rescue team SwiftWater Alpha Unit has been assigned to DEMO-EMG-1001.",
      type: "assignment",
      isRead: false,
    },
    {
      userId: teamUser.id,
      emergencyId: insertedEmergencies[0].id,
      message:
        "[DEMO DATA] New mission assigned: DEMO-EMG-1001 (Critical Flood - 5 affected).",
      type: "assignment",
      isRead: false,
    },
  ]);

  console.log("[SEED] Demo dataset created successfully (10 emergencies, 5 teams, 5 volunteers, 5 shelters, 5 resources).");
  return { seeded: true, message: "Demo dataset seeded successfully." };
}

// Allow running directly via `npm run db:seed`
const isDirectRun =
  process.argv[1] && process.argv[1].endsWith("seed.ts");

if (isDirectRun) {
  import("dotenv/config")
    .then(() => seedDemoData({ resetDemoOnly: true }))
    .then((res) => {
      console.log(res.message);
      process.exit(0);
    })
    .catch((err) => {
      console.error("[SEED ERROR]", err);
      process.exit(1);
    });
}
