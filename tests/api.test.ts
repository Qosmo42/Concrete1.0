import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import type { AddressInfo } from 'node:net';
import { createDatabase } from '../server/db.js';
import { createApp } from '../server/app.js';

let baseUrl = '';
let server: ReturnType<ReturnType<typeof createApp>['listen']>;

beforeAll(async () => {
  const db = createDatabase(':memory:');
  const app = createApp(db);
  await new Promise<void>((resolve) => {
    server = app.listen(0, () => {
      const addr = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe('Big Boss Digital Marketing Lead CRM API', () => {
  it('returns seeded leads and stats', async () => {
    const leadsRes = await fetch(`${baseUrl}/api/leads`);
    expect(leadsRes.status).toBe(200);
    const leadsData = await leadsRes.json();
    expect(leadsData.leads.length).toBeGreaterThanOrEqual(5);

    const statsRes = await fetch(`${baseUrl}/api/stats`);
    expect(statsRes.status).toBe(200);
    const stats = await statsRes.json();
    expect(stats.totalLeads).toBe(leadsData.leads.length);
    expect(stats.mappedCount).toBeGreaterThanOrEqual(5);
  });

  it('creates, modifies, logs call/whatsapp, and deletes a lead', async () => {
    // 1. Create
    const createRes = await fetch(`${baseUrl}/api/leads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test Client',
        company: 'Test Studio',
        phone: '+91 99999 88888',
        city: 'Kolkata',
        lat: 22.5726,
        lng: 88.3639,
        status: 'New',
        priority: 'Hot',
        estimatedValue: 50000,
      }),
    });
    expect(createRes.status).toBe(201);
    const { lead } = await createRes.json();
    expect(lead.name).toBe('Test Client');
    expect(lead.whatsapp).toBe('+91 99999 88888');

    // 2. Modify status
    const patchRes = await fetch(`${baseUrl}/api/leads/${lead.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'Qualified', city: 'Salt Lake, Kolkata' }),
    });
    expect(patchRes.status).toBe(200);
    const patched = await patchRes.json();
    expect(patched.lead.status).toBe('Qualified');
    expect(patched.lead.city).toBe('Salt Lake, Kolkata');

    // 3. Log Call & WhatsApp
    const callRes = await fetch(`${baseUrl}/api/leads/${lead.id}/activities`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'call', summary: 'Intro call completed' }),
    });
    expect(callRes.status).toBe(201);

    const waRes = await fetch(`${baseUrl}/api/leads/${lead.id}/activities`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'whatsapp', summary: 'Sent proposal PDF' }),
    });
    expect(waRes.status).toBe(201);

    // 4. Verify timeline
    const detailRes = await fetch(`${baseUrl}/api/leads/${lead.id}`);
    const detail = await detailRes.json();
    expect(detail.activities.length).toBe(4); // created + status_change + call + whatsapp

    // 5. Delete
    const delRes = await fetch(`${baseUrl}/api/leads/${lead.id}`, {
      method: 'DELETE',
    });
    expect(delRes.status).toBe(200);
  });

  it('rejects invalid lead creation without name or phone', async () => {
    const res = await fetch(`${baseUrl}/api/leads`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: '', phone: '' }),
    });
    expect(res.status).toBe(400);
  });

  it('marks daily attendance check-in and check-out', async () => {
    const checkInRes = await fetch(`${baseUrl}/api/attendance/check-in`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        employeeName: 'Dipankar',
        status: 'Present',
        notes: 'Field visit Khardah',
      }),
    });
    expect(checkInRes.status).toBe(201);
    const { record } = await checkInRes.json();
    expect(record.employeeName).toBe('Dipankar');
    expect(record.status).toBe('Present');
    expect(record.checkInTime).toBeTruthy();

    const checkOutRes = await fetch(`${baseUrl}/api/attendance/check-out`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ employeeName: 'Dipankar' }),
    });
    expect(checkOutRes.status).toBe(200);
    const outData = await checkOutRes.json();
    expect(outData.record.checkOutTime).toBeTruthy();

    const listRes = await fetch(`${baseUrl}/api/attendance`);
    const listData = await listRes.json();
    expect(listData.records.length).toBe(1);
  });

  it('manages courses, modules, video lessons, and student completion', async () => {
    const listRes = await fetch(`${baseUrl}/api/courses`);
    expect(listRes.status).toBe(200);
    const listData = await listRes.json();
    expect(listData.courses.length).toBe(3); // Web Design, SEO, Web Development

    const firstCourse = listData.courses[0];
    const modRes = await fetch(`${baseUrl}/api/courses/${firstCourse.id}/modules`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Bonus Module' }),
    });
    expect(modRes.status).toBe(201);
    const { module } = await modRes.json();

    const lessonRes = await fetch(`${baseUrl}/api/modules/${module.id}/lessons`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Live Class Video',
        videoUrl: '/uploads/videos/sample.mp4',
        duration: '12:00',
      }),
    });
    expect(lessonRes.status).toBe(201);
    const { lesson } = await lessonRes.json();

    const compRes = await fetch(`${baseUrl}/api/lessons/${lesson.id}/complete`, {
      method: 'POST',
    });
    expect(compRes.status).toBe(200);
    const compData = await compRes.json();
    expect(compData.completed).toBe(true);
  });

  it('tracks paid clients and records monthly payments', async () => {
    const res = await fetch(`${baseUrl}/api/paid-clients`);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.clients.length).toBe(4);
    expect(data.clients.map((c: any) => c.businessName)).toEqual([
      'UNIQUE COOLING CENTER',
      'Trinayani Boutique',
      'Pori Caterers',
      'Yantra Tattoo Ink',
    ]);

    const first = data.clients[0];
    const payRes = await fetch(`${baseUrl}/api/paid-clients/${first.id}/payments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: 2500,
        paymentMode: 'UPI',
        notes: 'December monthly fee',
      }),
    });
    expect(payRes.status).toBe(201);

    const afterRes = await fetch(`${baseUrl}/api/paid-clients`);
    const afterData = await afterRes.json();
    expect(afterData.summary.collectedThisMonth).toBe(2500);
    expect(afterData.clients[0].totalPaid).toBe(2500);
  });

  it('supports multiple employees joining with Google and earning ₹100/visit + ₹500/sale', async () => {
    const joinRes = await fetch(`${baseUrl}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Rahul Das',
        email: 'rahul.das@gmail.com',
      }),
    });
    expect(joinRes.status).toBe(201);
    const { employee } = await joinRes.json();
    expect(employee.email).toBe('rahul.das@gmail.com');

    // Mark a shop visit (₹100)
    const leadsRes = await fetch(`${baseUrl}/api/leads`);
    const { leads } = await leadsRes.json();
    const visitRes = await fetch(`${baseUrl}/api/attendance/check-in`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        employeeId: employee.id,
        employeeName: employee.name,
        status: 'Present',
        shopId: leads[0].id,
      }),
    });
    expect(visitRes.status).toBe(201);

    // Record a Website + GMB Profile ₹5,000 sale (₹500 commission)
    const saleRes = await fetch(`${baseUrl}/api/sales`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        employeeId: employee.id,
        employeeName: employee.name,
        leadId: leads[0].id,
        packageName: 'Website + GMB Profile',
        saleAmount: 5000,
        commissionAmount: 500,
      }),
    });
    expect(saleRes.status).toBe(201);

    const empRes = await fetch(`${baseUrl}/api/employees`);
    const empData = await empRes.json();
    const rahul = empData.employees.find((e: any) => e.id === employee.id);
    expect(rahul.visitsCount).toBe(1);
    expect(rahul.visitEarnings).toBe(100);
    expect(rahul.salesCount).toBe(1);
    expect(rahul.salesEarnings).toBe(500);
    expect(rahul.totalEarned).toBe(600);
  });
});
