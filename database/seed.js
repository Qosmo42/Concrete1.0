import bcrypt from 'bcryptjs';
import { getDb } from '../backend/lib/db.js';
import { HYDERABAD_WARDS, resolveAuthorityChain } from '../backend/lib/hyderabad.js';
import { calculateContractorScore, getLevelForXp, XP_REWARDS } from '../backend/lib/gamification.js';

const now = new Date();
const daysAgo = (d) => new Date(now.getTime() - d * 86400000).toISOString();

export function seedDatabase({ reset = true } = {}) {
  const db = getDb();

  if (reset) {
    const tables = [
      'xp_events', 'audit_logs', 'notifications', 'forums', 'repairs',
      'ai_analyses', 'complaints', 'roads', 'contractors', 'authorities',
      'wards', 'users', 'datasets',
    ];
    for (const t of tables) {
      db.prepare(`DELETE FROM ${t}`).run();
    }
  }

  const ts = now.toISOString();
  const passwordHash = bcrypt.hashSync('Sadak@2026', 10);

  // 1. Seed Users (one per role + extra citizens across Hyderabad localities)
  const users = [
    { id: 'usr_citizen_1', email: 'citizen@sadaksaathi.in', full_name: 'Aarav Reddy', role: 'citizen', xp: 620, ward: 'Madhapur', zone: 'Serilingampally', district: 'Rangareddy' },
    { id: 'usr_citizen_2', email: 'ananya.rao@sadaksaathi.in', full_name: 'Ananya Rao', role: 'citizen', xp: 2150, ward: 'Banjara Hills', zone: 'Khairatabad', district: 'Hyderabad' },
    { id: 'usr_citizen_3', email: 'karthik.nair@sadaksaathi.in', full_name: 'Karthik Nair', role: 'citizen', xp: 340, ward: 'Uppal', zone: 'LB Nagar', district: 'Medchal-Malkajgiri' },
    { id: 'usr_junior', email: 'junior@sadaksaathi.in', full_name: 'Srinivas Goud', role: 'junior_officer', xp: 1200, ward: 'Khairatabad', zone: 'Khairatabad', district: 'Hyderabad' },
    { id: 'usr_inspector', email: 'inspector@sadaksaathi.in', full_name: 'Meera Krishnan', role: 'road_inspector', xp: 1800, ward: 'Secunderabad', zone: 'Secunderabad', district: 'Hyderabad' },
    { id: 'usr_engineer', email: 'engineer@sadaksaathi.in', full_name: 'Rajeshwar Sharma', role: 'executive_engineer', xp: 2400, ward: 'LB Nagar', zone: 'LB Nagar', district: 'Rangareddy' },
    { id: 'usr_district', email: 'district@sadaksaathi.in', full_name: 'Kavitha Deshmukh', role: 'district_authority', xp: 3100, ward: 'Khairatabad', zone: 'Khairatabad', district: 'Hyderabad' },
    { id: 'usr_state', email: 'state@sadaksaathi.in', full_name: 'Venkatesh Murthy', role: 'state_authority', xp: 4500, ward: 'Khairatabad', zone: 'Khairatabad', district: 'Hyderabad' },
    { id: 'usr_contractor', email: 'contractor@sadaksaathi.in', full_name: 'Deccan Infra Ops', role: 'contractor', xp: 900, ward: 'Gachibowli', zone: 'Serilingampally', district: 'Rangareddy' },
    { id: 'usr_admin', email: 'admin@sadaksaathi.in', full_name: 'Priya Menon', role: 'admin', xp: 5200, ward: 'Madhapur', zone: 'Serilingampally', district: 'Rangareddy' },
    { id: 'usr_superadmin', email: 'superadmin@sadaksaathi.in', full_name: 'Vikramaditya Varma', role: 'super_admin', xp: 16200, ward: 'Khairatabad', zone: 'Khairatabad', district: 'Hyderabad' },
  ];

  const insertUser = db.prepare(`
    INSERT INTO users (id, email, password_hash, full_name, role, status, xp, level, ward, zone, district, state, country, created_at, updated_at)
    VALUES (@id, @email, @password_hash, @full_name, @role, 'active', @xp, @level, @ward, @zone, @district, 'Telangana', 'India', @ts, @ts)
  `);
  for (const u of users) {
    insertUser.run({ ...u, password_hash: passwordHash, level: getLevelForXp(u.xp).name, ts });
  }

  // 2. Seed Wards (12 Hyderabad wards/localities)
  const insertWard = db.prepare(`
    INSERT INTO wards (id, name, zone, district, state, country, lat, lng, length_km, health_score, footpath_coverage_percent, ward_office, department, created_at, updated_at)
    VALUES (@id, @name, @zone, @district, 'Telangana', 'India', @lat, @lng, @length_km, @health_score, @footpath_coverage_percent, @ward_office, 'GHMC Engineering (Roads & Maintenance) Department', @ts, @ts)
  `);
  for (const w of HYDERABAD_WARDS) {
    insertWard.run({ ...w, ts });
  }

  // 3. Seed Contractors (6 fictional Hyderabad-sounding contractors)
  const contractorsData = [
    { id: 'con_01', name: 'Deccan Infra Works Pvt. Ltd.', registration_no: 'TG-GHMC-2021-014', contact_email: 'ops@deccaninfra.example', phone: '+91-40-23110011', zone: 'Serilingampally', completed_jobs: 24, active_projects: 3, open_complaints: 2, budget_managed: 48500000, reliability_score: 91, resolution_rate: 92, citizen_rating: 4.5, repair_completion_rate: 94 },
    { id: 'con_02', name: 'Bhagyanagar Roadways', registration_no: 'TG-GHMC-2020-089', contact_email: 'desk@bhagyanagarroads.example', phone: '+91-40-23110022', zone: 'Khairatabad', completed_jobs: 19, active_projects: 4, open_complaints: 5, budget_managed: 36000000, reliability_score: 82, resolution_rate: 84, citizen_rating: 4.1, repair_completion_rate: 85 },
    { id: 'con_03', name: 'Charminar Civil Projects', registration_no: 'TG-GHMC-2019-112', contact_email: 'contact@charminarcivil.example', phone: '+91-40-23110033', zone: 'Charminar', completed_jobs: 14, active_projects: 5, open_complaints: 9, budget_managed: 29000000, reliability_score: 64, resolution_rate: 65, citizen_rating: 3.4, repair_completion_rate: 68 },
    { id: 'con_04', name: 'Golconda Highways Corp.', registration_no: 'TG-RNB-2022-045', contact_email: 'projects@golcondahighways.example', phone: '+91-40-23110044', zone: 'Secunderabad', completed_jobs: 21, active_projects: 2, open_complaints: 3, budget_managed: 54000000, reliability_score: 88, resolution_rate: 89, citizen_rating: 4.3, repair_completion_rate: 90 },
    { id: 'con_05', name: 'Secunderabad Infra Solutions', registration_no: 'TG-GHMC-2021-067', contact_email: 'info@secbadinfra.example', phone: '+91-40-23110055', zone: 'Kukatpally', completed_jobs: 16, active_projects: 3, open_complaints: 6, budget_managed: 31500000, reliability_score: 74, resolution_rate: 76, citizen_rating: 3.8, repair_completion_rate: 78 },
    { id: 'con_06', name: 'Telangana Asphalt & Engineering', registration_no: 'TG-HMDA-2020-031', contact_email: 'team@tgasphalt.example', phone: '+91-40-23110066', zone: 'LB Nagar', completed_jobs: 12, active_projects: 4, open_complaints: 11, budget_managed: 26000000, reliability_score: 58, resolution_rate: 56, citizen_rating: 3.1, repair_completion_rate: 60 },
  ];

  const insertContractor = db.prepare(`
    INSERT INTO contractors (id, name, registration_no, contact_email, phone, zone, completed_jobs, active_projects, open_complaints, budget_managed, reliability_score, resolution_rate, citizen_rating, repair_completion_rate, accountability_score, created_at, updated_at)
    VALUES (@id, @name, @registration_no, @contact_email, @phone, @zone, @completed_jobs, @active_projects, @open_complaints, @budget_managed, @reliability_score, @resolution_rate, @citizen_rating, @repair_completion_rate, @accountability_score, @ts, @ts)
  `);
  for (const c of contractorsData) {
    const score = calculateContractorScore({
      avgRoadHealth: c.reliability_score,
      openComplaints: c.open_complaints,
      resolutionRate: c.resolution_rate,
      citizenRating: c.citizen_rating,
      repairCompletionRate: c.repair_completion_rate,
    });
    insertContractor.run({ ...c, accountability_score: score, ts });
  }

  // 4. Seed Authorities
  const authorities = [
    { id: 'auth_ghmc_eng', name: 'GHMC Engineering (Roads & Maintenance) Department', department: 'Engineering', level: 'Municipal', zone: 'All', district: 'Hyderabad', contact_email: 'roads@ghmc.example', accountability_score: 79, avg_resolution_hours: 44 },
    { id: 'auth_hmwssb', name: 'HMWSSB (Hyderabad Metropolitan Water Supply & Sewerage Board)', department: 'Water & Sewerage', level: 'Metropolitan', zone: 'All', district: 'Hyderabad', contact_email: 'drainage@hmwssb.example', accountability_score: 72, avg_resolution_hours: 52 },
    { id: 'auth_tgrnb', name: 'Telangana R&B (Roads & Buildings) Department', department: 'Highways', level: 'State', zone: 'All', district: 'Telangana', contact_email: 'highways@tgrnb.example', accountability_score: 83, avg_resolution_hours: 38 },
    { id: 'auth_hmda', name: 'HMDA (Hyderabad Metropolitan Development Authority)', department: 'ORR & Urban Planning', level: 'Metropolitan', zone: 'All', district: 'Rangareddy', contact_email: 'orr@hmda.example', accountability_score: 87, avg_resolution_hours: 30 },
  ];
  const insertAuthority = db.prepare(`
    INSERT INTO authorities (id, name, department, level, zone, district, state, contact_email, accountability_score, avg_resolution_hours, created_at)
    VALUES (@id, @name, @department, @level, @zone, @district, 'Telangana', @contact_email, @accountability_score, @avg_resolution_hours, @ts)
  `);
  for (const a of authorities) insertAuthority.run({ ...a, ts });

  // 5. Seed 20 Hyderabad Roads across all 6 zones
  const roadsSeed = [
    { id: 'hyd_road_01', name: 'Tank Bund Road', code: 'GHMC-KH-01', type: 'Urban Arterial', owner: 'GHMC', ward: 'Khairatabad', zone: 'Khairatabad', district: 'Hyderabad', health: 86, len: 3.1, con: 'con_02', alloc: 24000000, spent: 19500000, coords: [[17.4125, 78.4770], [17.4235, 78.4810], [17.4320, 78.4860]] },
    { id: 'hyd_road_02', name: 'Necklace Road', code: 'GHMC-KH-02', type: 'Urban Boulevard', owner: 'HMDA', ward: 'Khairatabad', zone: 'Khairatabad', district: 'Hyderabad', health: 90, len: 3.4, con: 'con_01', alloc: 28000000, spent: 22000000, coords: [[17.4160, 78.4630], [17.4265, 78.4685], [17.4345, 78.4755]] },
    { id: 'hyd_road_03', name: 'Banjara Hills Road No. 1', code: 'GHMC-KH-03', type: 'Urban Arterial', owner: 'GHMC', ward: 'Banjara Hills', zone: 'Khairatabad', district: 'Hyderabad', health: 84, len: 2.8, con: 'con_02', alloc: 21000000, spent: 17000000, coords: [[17.4140, 78.4480], [17.4175, 78.4395], [17.4205, 78.4310]] },
    { id: 'hyd_road_04', name: 'Banjara Hills Road No. 12', code: 'GHMC-KH-04', type: 'Urban Street', owner: 'GHMC', ward: 'Banjara Hills', zone: 'Khairatabad', district: 'Hyderabad', health: 74, len: 2.4, con: 'con_02', alloc: 16500000, spent: 13000000, coords: [[17.4090, 78.4420], [17.4125, 78.4340], [17.4150, 78.4265]] },
    { id: 'hyd_road_05', name: 'Jubilee Hills Road No. 36', code: 'GHMC-KH-05', type: 'Urban Arterial', owner: 'GHMC', ward: 'Banjara Hills', zone: 'Khairatabad', district: 'Hyderabad', health: 88, len: 3.0, con: 'con_01', alloc: 26000000, spent: 21000000, coords: [[17.4260, 78.4120], [17.4325, 78.4060], [17.4390, 78.4005]] },
    { id: 'hyd_road_06', name: 'Punjagutta Road', code: 'GHMC-KH-06', type: 'Urban Arterial', owner: 'GHMC', ward: 'Khairatabad', zone: 'Khairatabad', district: 'Hyderabad', health: 66, len: 2.2, con: 'con_02', alloc: 19000000, spent: 15500000, coords: [[17.4240, 78.4545], [17.4285, 78.4510], [17.4325, 78.4475]] },
    { id: 'hyd_road_07', name: 'Ameerpet Main Road', code: 'GHMC-KH-07', type: 'Urban Arterial', owner: 'GHMC', ward: 'Ameerpet', zone: 'Khairatabad', district: 'Hyderabad', health: 55, len: 2.6, con: 'con_05', alloc: 22000000, spent: 18500000, coords: [[17.4345, 78.4495], [17.4385, 78.4445], [17.4430, 78.4405]] },
    { id: 'hyd_road_08', name: 'Begumpet Road', code: 'GHMC-SC-01', type: 'State Highway', owner: 'Telangana R&B', ward: 'Secunderabad', zone: 'Secunderabad', district: 'Hyderabad', health: 78, len: 3.5, con: 'con_04', alloc: 31000000, spent: 24500000, coords: [[17.4410, 78.4620], [17.4435, 78.4710], [17.4455, 78.4810]] },
    { id: 'hyd_road_09', name: 'Sardar Patel Road (Secunderabad)', code: 'GHMC-SC-02', type: 'Urban Arterial', owner: 'GHMC', ward: 'Secunderabad', zone: 'Secunderabad', district: 'Hyderabad', health: 81, len: 3.2, con: 'con_04', alloc: 27000000, spent: 21500000, coords: [[17.4425, 78.4850], [17.4445, 78.4945], [17.4470, 78.5040]] },
    { id: 'hyd_road_10', name: 'Mehdipatnam Main Road', code: 'GHMC-KH-08', type: 'Urban Arterial', owner: 'GHMC', ward: 'Mehdipatnam', zone: 'Khairatabad', district: 'Hyderabad', health: 44, len: 2.7, con: 'con_03', alloc: 17500000, spent: 14000000, coords: [[17.3945, 78.4360], [17.3960, 78.4290], [17.3980, 78.4215]] },
    { id: 'hyd_road_11', name: 'Tolichowki Road', code: 'GHMC-KH-09', type: 'Urban Street', owner: 'GHMC', ward: 'Mehdipatnam', zone: 'Khairatabad', district: 'Hyderabad', health: 49, len: 2.5, con: 'con_03', alloc: 15000000, spent: 12000000, coords: [[17.3990, 78.4190], [17.4025, 78.4125], [17.4060, 78.4060]] },
    { id: 'hyd_road_12', name: 'Charminar Road', code: 'GHMC-CH-01', type: 'Heritage Street', owner: 'GHMC', ward: 'Charminar', zone: 'Charminar', district: 'Hyderabad', health: 52, len: 1.9, con: 'con_03', alloc: 14000000, spent: 11200000, coords: [[17.3600, 78.4730], [17.3635, 78.4750], [17.3675, 78.4765]] },
    { id: 'hyd_road_13', name: 'Dilsukhnagar Main Road', code: 'GHMC-LB-01', type: 'National Highway', owner: 'Telangana R&B', ward: 'Dilsukhnagar', zone: 'LB Nagar', district: 'Hyderabad', health: 53, len: 3.1, con: 'con_06', alloc: 25000000, spent: 20500000, coords: [[17.3710, 78.5190], [17.3685, 78.5260], [17.3660, 78.5335]] },
    { id: 'hyd_road_14', name: 'LB Nagar Ring Road', code: 'GHMC-LB-02', type: 'Urban Arterial', owner: 'GHMC', ward: 'LB Nagar', zone: 'LB Nagar', district: 'Rangareddy', health: 65, len: 3.8, con: 'con_06', alloc: 29500000, spent: 23000000, coords: [[17.3490, 78.5460], [17.3455, 78.5525], [17.3420, 78.5590]] },
    { id: 'hyd_road_15', name: 'Uppal Main Road', code: 'GHMC-LB-03', type: 'State Highway', owner: 'Telangana R&B', ward: 'Uppal', zone: 'LB Nagar', district: 'Medchal-Malkajgiri', health: 37, len: 3.3, con: 'con_06', alloc: 23000000, spent: 19000000, coords: [[17.4005, 78.5520], [17.4020, 78.5605], [17.4040, 78.5690]] },
    { id: 'hyd_road_16', name: 'Uppal Ring Road', code: 'GHMC-LB-04', type: 'Urban Arterial', owner: 'GHMC', ward: 'Uppal', zone: 'LB Nagar', district: 'Medchal-Malkajgiri', health: 42, len: 2.9, con: 'con_06', alloc: 18500000, spent: 15000000, coords: [[17.4045, 78.5570], [17.3995, 78.5615], [17.3950, 78.5655]] },
    { id: 'hyd_road_17', name: 'Hitech City Road (Madhapur)', code: 'GHMC-SL-01', type: 'IT Corridor Arterial', owner: 'GHMC', ward: 'Madhapur', zone: 'Serilingampally', district: 'Rangareddy', health: 83, len: 3.6, con: 'con_01', alloc: 34000000, spent: 26000000, coords: [[17.4440, 78.3820], [17.4485, 78.3905], [17.4530, 78.3985]] },
    { id: 'hyd_road_18', name: 'Gachibowli-Miyapur Road', code: 'GHMC-SL-02', type: 'Urban Arterial', owner: 'GHMC', ward: 'Gachibowli', zone: 'Serilingampally', district: 'Rangareddy', health: 87, len: 4.5, con: 'con_01', alloc: 38000000, spent: 29500000, coords: [[17.4405, 78.3490], [17.4520, 78.3530], [17.4650, 78.3565]] },
    { id: 'hyd_road_19', name: 'KPHB Main Road (Kukatpally)', code: 'GHMC-KP-01', type: 'Urban Arterial', owner: 'GHMC', ward: 'Kukatpally', zone: 'Kukatpally', district: 'Medchal-Malkajgiri', health: 62, len: 3.0, con: 'con_05', alloc: 21500000, spent: 17500000, coords: [[17.4820, 78.4040], [17.4855, 78.4135], [17.4890, 78.4220]] },
    { id: 'hyd_road_20', name: 'Outer Ring Road (ORR) Service Road', code: 'HMDA-ORR-01', type: 'Expressway Service Road', owner: 'HMDA', ward: 'Gachibowli', zone: 'Serilingampally', district: 'Rangareddy', health: 91, len: 5.2, con: 'con_01', alloc: 45000000, spent: 34000000, coords: [[17.4320, 78.3340], [17.4410, 78.3360], [17.4510, 78.3385]] },
  ];

  const insertRoad = db.prepare(`
    INSERT INTO roads (id, name, road_code, road_type, owner_type, ward, zone, district, state, country, authority_name, last_repair_date, construction_date, status, length_km, health_score, total_complaints, active_complaints, contractor_id, contractor_name, allocated_budget, spent_budget, budget_remaining, funding_source, traffic_density, footpath_coverage_percent, coordinates_json, created_at, updated_at)
    VALUES (@id, @name, @road_code, @road_type, @owner_type, @ward, @zone, @district, 'Telangana', 'India', @authority_name, @last_repair_date, @construction_date, @status, @length_km, @health_score, 0, 0, @contractor_id, @contractor_name, @allocated_budget, @spent_budget, @budget_remaining, @funding_source, @traffic_density, @footpath_coverage_percent, @coordinates_json, @ts, @ts)
  `);

  const contractorById = Object.fromEntries(contractorsData.map((c) => [c.id, c]));
  for (const r of roadsSeed) {
    const statusLabel = r.health >= 80 ? 'Excellent' : r.health >= 60 ? 'Good' : r.health >= 40 ? 'Moderate' : 'Critical';
    const chain = resolveAuthorityChain({ ward: r.ward, category: 'Pothole', road: { name: r.name, owner_type: r.owner, road_type: r.type } });
    insertRoad.run({
      id: r.id,
      name: r.name,
      road_code: r.code,
      road_type: r.type,
      owner_type: r.owner,
      ward: r.ward,
      zone: r.zone,
      district: r.district,
      authority_name: chain.primaryAuthority,
      last_repair_date: daysAgo(45),
      construction_date: daysAgo(600),
      status: statusLabel,
      length_km: r.len,
      health_score: r.health,
      contractor_id: r.con,
      contractor_name: contractorById[r.con]?.name || 'Deccan Infra Works Pvt. Ltd.',
      allocated_budget: r.alloc,
      spent_budget: r.spent,
      budget_remaining: r.alloc - r.spent,
      funding_source: r.owner === 'HMDA' ? 'HMDA Infrastructure Fund' : r.owner === 'Telangana R&B' ? 'Telangana State Highway Fund' : 'GHMC Capital Works Fund',
      traffic_density: r.health < 55 ? 'Very High' : 'High',
      footpath_coverage_percent: r.health >= 80 ? 78 : r.health >= 60 ? 60 : 44,
      coordinates_json: JSON.stringify(r.coords),
      ts,
    });
  }

  // 6. Seed 30 Complaints across Hyderabad localities
  const complaintTemplates = [
    ['Deep pothole near metro pillar', 'Pothole', 'Critical', 'In Progress', 15, 2],
    ['Severe waterlogging after evening rain', 'Waterlogging', 'High', 'Assigned', 10, 4],
    ['Broken asphalt edge near bus stop', 'Broken Road', 'High', 'Under Review', 16, 1],
    ['Missing pedestrian crossing signage', 'Missing Signage', 'Medium', 'Submitted', 7, 6],
    ['Open stormwater drain cover', 'Drainage Issue', 'Critical', 'Assigned', 13, 3],
    ['Longitudinal cracks near flyover ramp', 'Crack', 'Medium', 'AI Verified', 1, 5],
    ['Unbarricaded trenching work', 'Unsafe Construction', 'High', 'Under Review', 19, 8],
    ['Multiple potholes at junction', 'Pothole', 'Critical', 'Resolved', 14, 18],
    ['Clogged storm drain causing overflow', 'Drainage Issue', 'High', 'Resolved', 17, 21],
    ['Damaged speed breaker without paint', 'Missing Signage', 'Medium', 'Resolved', 3, 25],
  ];

  const insertComplaint = db.prepare(`
    INSERT INTO complaints (id, title, description, category, severity, status, lat, lng, address, road_id, road_name, ward, zone, district, state, country, authority, authority_chain_json, media_urls_json, ai_confidence, ai_severity_score, ai_issue_type, ai_source, is_duplicate, upvotes, upvoted_by_json, verified_count, verified_by_json, reporter_id, reporter_name, reporter_email, contractor_id, contractor_name, created_date, updated_date)
    VALUES (@id, @title, @description, @category, @severity, @status, @lat, @lng, @address, @road_id, @road_name, @ward, @zone, @district, 'Telangana', 'India', @authority, @authority_chain_json, '[]', @ai_confidence, @ai_severity_score, @ai_issue_type, 'fallback', 0, @upvotes, '[]', @verified_count, '[]', @reporter_id, @reporter_name, @reporter_email, @contractor_id, @contractor_name, @created_date, @updated_date)
  `);

  const insertAi = db.prepare(`
    INSERT INTO ai_analyses (id, complaint_id, road_id, authority, contractor_id, issue_type, confidence, severity_score, duplicate_detection, bounding_boxes_json, detection_metadata_json, created_at)
    VALUES (@id, @complaint_id, @road_id, @authority, @contractor_id, @issue_type, @confidence, @severity_score, 0, '[]', @meta, @created_at)
  `);

  const citizenPool = users.slice(0, 3);
  for (let i = 0; i < 30; i++) {
    const tpl = complaintTemplates[i % complaintTemplates.length];
    const road = roadsSeed[(i * 3 + tpl[4]) % roadsSeed.length];
    const coord = road.coords[i % road.coords.length];
    const jitterLat = coord[0] + ((i % 5) - 2) * 0.0008;
    const jitterLng = coord[1] + ((i % 4) - 1.5) * 0.0008;
    const reporter = citizenPool[i % citizenPool.length];
    const chain = resolveAuthorityChain({ ward: road.ward, category: tpl[1], road: { name: road.name, owner_type: road.owner, road_type: road.type } });
    const cId = `cmp_${String(i + 1).padStart(3, '0')}`;
    const createdDate = daysAgo(tpl[5] + (i % 12));
    const status = i % 4 === 0 ? 'Resolved' : tpl[3];
    const sevScore = tpl[2] === 'Critical' ? 9.1 : tpl[2] === 'High' ? 7.4 : tpl[2] === 'Medium' ? 4.8 : 2.3;
    const conf = 78 + (i % 19);

    insertComplaint.run({
      id: cId,
      title: `${tpl[0]} — ${road.name}`,
      description: `Reported on ${road.name} (${road.ward}, ${road.zone} Zone). Commuters face hazards during peak traffic hours.`,
      category: tpl[1],
      severity: tpl[2],
      status,
      lat: Number(jitterLat.toFixed(6)),
      lng: Number(jitterLng.toFixed(6)),
      address: `${road.name}, ${road.ward}, Hyderabad, Telangana`,
      road_id: road.id,
      road_name: road.name,
      ward: road.ward,
      zone: road.zone,
      district: road.district,
      authority: chain.primaryAuthority,
      authority_chain_json: JSON.stringify(chain.chain),
      ai_confidence: conf,
      ai_severity_score: sevScore,
      ai_issue_type: tpl[1],
      upvotes: 4 + (i % 18),
      verified_count: 1 + (i % 6),
      reporter_id: reporter.id,
      reporter_name: reporter.full_name,
      reporter_email: reporter.email,
      contractor_id: ['Assigned', 'In Progress', 'Resolved'].includes(status) ? road.con : null,
      contractor_name: ['Assigned', 'In Progress', 'Resolved'].includes(status) ? contractorById[road.con]?.name : null,
      created_date: createdDate,
      updated_date: status === 'Resolved' ? daysAgo(1) : createdDate,
    });

    insertAi.run({
      id: `ai_${cId}`,
      complaint_id: cId,
      road_id: road.id,
      authority: chain.primaryAuthority,
      contractor_id: road.con,
      issue_type: tpl[1],
      confidence: conf,
      severity_score: sevScore,
      meta: JSON.stringify({ source: 'seed', model: 'sadaksaathi-demo' }),
      created_at: createdDate,
    });
  }

  // Update road complaint counts
  db.prepare(`
    UPDATE roads SET
      total_complaints = (SELECT COUNT(*) FROM complaints c WHERE c.road_id = roads.id),
      active_complaints = (SELECT COUNT(*) FROM complaints c WHERE c.road_id = roads.id AND c.status NOT IN ('Resolved', 'Rejected'))
  `).run();

  // 7. Seed Repairs
  const insertRepair = db.prepare(`
    INSERT INTO repairs (id, road_id, road_name, complaint_id, contractor_id, contractor_name, title, description, status, progress_percent, estimated_cost, spent_cost, started_at, completed_at, created_by, created_date, updated_date)
    VALUES (@id, @road_id, @road_name, @complaint_id, @contractor_id, @contractor_name, @title, @description, @status, @progress_percent, @estimated_cost, @spent_cost, @started_at, @completed_at, 'usr_engineer', @created_date, @updated_date)
  `);
  const repairItems = [
    { id: 'rep_01', road_id: 'hyd_road_15', road_name: 'Uppal Main Road', complaint_id: 'cmp_001', contractor_id: 'con_06', contractor_name: 'Telangana Asphalt & Engineering', title: 'Emergency pothole patching near Uppal X Road', description: 'Cold-mix and hot-mix resurfacing over 450m stretch.', status: 'In Progress', progress_percent: 65, estimated_cost: 1250000, spent_cost: 810000, started_at: daysAgo(5), completed_at: null },
    { id: 'rep_02', road_id: 'hyd_road_10', road_name: 'Mehdipatnam Main Road', complaint_id: 'cmp_003', contractor_id: 'con_03', contractor_name: 'Charminar Civil Projects', title: 'Carriageway edge restoration & kerb repair', description: 'Rebuilding damaged shoulder and drainage inlet.', status: 'Assigned', progress_percent: 20, estimated_cost: 950000, spent_cost: 190000, started_at: daysAgo(2), completed_at: null },
    { id: 'rep_03', road_id: 'hyd_road_17', road_name: 'Hitech City Road (Madhapur)', complaint_id: 'cmp_009', contractor_id: 'con_01', contractor_name: 'Deccan Infra Works Pvt. Ltd.', title: 'Stormwater grating replacement & milling', description: 'Replaced broken cast-iron grates and leveled asphalt.', status: 'Resolved', progress_percent: 100, estimated_cost: 780000, spent_cost: 745000, started_at: daysAgo(12), completed_at: daysAgo(3) },
  ];
  for (const rep of repairItems) {
    insertRepair.run({ ...rep, created_date: daysAgo(6), updated_date: ts });
  }

  // 8. Seed 8 Community Governance Forum Posts
  const forumPosts = [
    { id: 'frm_01', title: 'Monsoon waterlogging near Uppal Ring Road needs permanent storm drain', content: 'Every heavy shower floods the service lane near Uppal Metro. Requesting HMWSSB and GHMC joint inspection.', topic: 'Flooding', road_id: 'hyd_road_16', road_name: 'Uppal Ring Road', authority_name: 'HMWSSB (Hyderabad Metropolitan Water Supply & Sewerage Board)', ward: 'Uppal', zone: 'LB Nagar', author: users[2], upvotes: 34, downvotes: 2, views: 210 },
    { id: 'frm_02', title: 'Ameerpet Main Road resurfacing delay — commuters stuck daily', content: 'Milling was done two weeks ago near Maitrivanam, but fresh asphalt laying is still pending.', topic: 'Repair Delay', road_id: 'hyd_road_07', road_name: 'Ameerpet Main Road', authority_name: 'GHMC Engineering (Roads & Maintenance) Department', ward: 'Ameerpet', zone: 'Khairatabad', author: users[0], upvotes: 48, downvotes: 1, views: 342 },
    { id: 'frm_03', title: 'Dark stretch on Mehdipatnam-Tolichowki corridor', content: '12 consecutive LED streetlights are out near Pillar 45, creating severe night-time pedestrian risk.', topic: 'Streetlights', road_id: 'hyd_road_10', road_name: 'Mehdipatnam Main Road', authority_name: 'GHMC Engineering (Roads & Maintenance) Department', ward: 'Mehdipatnam', zone: 'Khairatabad', author: users[1], upvotes: 29, downvotes: 0, views: 185 },
    { id: 'frm_04', title: 'Missing zebra crossings outside KPHB schools', content: 'High morning traffic speed near KPHB Main Road requires thermoplastic zebra crossings and warning signage.', topic: 'Safety', road_id: 'hyd_road_19', road_name: 'KPHB Main Road (Kukatpally)', authority_name: 'GHMC Engineering (Roads & Maintenance) Department', ward: 'Kukatpally', zone: 'Kukatpally', author: users[0], upvotes: 41, downvotes: 1, views: 276 },
    { id: 'frm_05', title: 'Appreciation: Quick pothole fix on Hitech City Road', content: 'Reported a deep crater near Cyber Towers on Monday; Deccan Infra completed patching by Thursday.', topic: 'Trending', road_id: 'hyd_road_17', road_name: 'Hitech City Road (Madhapur)', authority_name: 'GHMC Engineering (Roads & Maintenance) Department', ward: 'Madhapur', zone: 'Serilingampally', author: users[1], upvotes: 63, downvotes: 3, views: 418 },
    { id: 'frm_06', title: 'Dilsukhnagar Main Road bus bay broken concrete', content: 'Heavy buses have cracked the concrete slab at the bus stop, causing axle-deep potholes.', topic: 'Repair Delay', road_id: 'hyd_road_13', road_name: 'Dilsukhnagar Main Road', authority_name: 'Telangana R&B (Roads & Buildings) Department', ward: 'Dilsukhnagar', zone: 'LB Nagar', author: users[2], upvotes: 27, downvotes: 1, views: 164 },
    { id: 'frm_07', title: 'ORR Service Road cycling & pedestrian safety audit', content: 'Requesting reflective bollards along the Gachibowli ORR service road curves.', topic: 'Safety', road_id: 'hyd_road_20', road_name: 'Outer Ring Road (ORR) Service Road', authority_name: 'HMDA (Hyderabad Metropolitan Development Authority)', ward: 'Gachibowli', zone: 'Serilingampally', author: users[0], upvotes: 38, downvotes: 2, views: 229 },
    { id: 'frm_08', title: 'Drainage overflow near Charminar pedestrian zone', content: 'Evening market crowd affected by overflowing manhole near Laad Bazaar approach.', topic: 'Flooding', road_id: 'hyd_road_12', road_name: 'Charminar Road', authority_name: 'HMWSSB (Hyderabad Metropolitan Water Supply & Sewerage Board)', ward: 'Charminar', zone: 'Charminar', author: users[1], upvotes: 52, downvotes: 0, views: 311 },
  ];

  const insertForum = db.prepare(`
    INSERT INTO forums (id, title, content, topic, road_id, road_name, authority_name, ward, zone, author_id, author_name, author_level, upvotes, downvotes, voted_by_json, views, comments_json, created_date, updated_date)
    VALUES (@id, @title, @content, @topic, @road_id, @road_name, @authority_name, @ward, @zone, @author_id, @author_name, @author_level, @upvotes, @downvotes, '{}', @views, @comments_json, @created_date, @updated_date)
  `);
  for (let i = 0; i < forumPosts.length; i++) {
    const f = forumPosts[i];
    const sampleComments = [
      { id: `cmt_${i}_1`, author_id: users[1].id, author_name: users[1].full_name, author_level: getLevelForXp(users[1].xp).name, content: 'Confirmed this on my morning commute today. Escalating with photos.', upvotes: 4, upvoted_by: [], created_at: daysAgo(2) },
    ];
    insertForum.run({
      id: f.id,
      title: f.title,
      content: f.content,
      topic: f.topic,
      road_id: f.road_id,
      road_name: f.road_name,
      authority_name: f.authority_name,
      ward: f.ward,
      zone: f.zone,
      author_id: f.author.id,
      author_name: f.author.full_name,
      author_level: getLevelForXp(f.author.xp).name,
      upvotes: f.upvotes,
      downvotes: f.downvotes,
      views: f.views,
      comments_json: JSON.stringify(sampleComments),
      created_date: daysAgo(i + 1),
      updated_date: daysAgo(i),
    });
  }

  // 9. Seed Notifications & XP Events
  db.prepare(`
    INSERT INTO notifications (id, user_id, user_email, title, message, type, link, is_read, created_date)
    VALUES ('not_01', 'usr_citizen_1', 'citizen@sadaksaathi.in', 'Complaint Assigned', 'Your report on Uppal Main Road has been assigned to a contractor.', 'repair_assigned', '/complaints/cmp_001', 0, ?)
  `).run(daysAgo(1));

  db.prepare(`
    INSERT INTO xp_events (id, user_id, user_email, action, points, reference_id, description, created_at)
    VALUES ('xp_01', 'usr_citizen_1', 'citizen@sadaksaathi.in', 'FILE_COMPLAINT', ?, 'cmp_001', 'Filed road hazard complaint', ?)
  `).run(XP_REWARDS.FILE_COMPLAINT, daysAgo(2));

  console.log('[seed] Sadak Saathi Hyderabad database seeded successfully.');
  console.log(`[seed] Wards: ${HYDERABAD_WARDS.length}, Roads: ${roadsSeed.length}, Contractors: ${contractorsData.length}, Complaints: 30, Forum Posts: ${forumPosts.length}, Users: ${users.length}`);
}

// Run directly via `npm run seed`
const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop());
if (isMain) {
  seedDatabase({ reset: true });
}
