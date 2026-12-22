import crypto from 'node:crypto';
import { loadCourses, saveCourses } from './storage.js';
import { readBody, sendError, sendJson } from './utils.js';
import { validateCourse } from './validate.js';

export async function handleInfo(req, res) {
    sendJson(res, 200, {
        name: 'Rassul Sissenbay',
        group: 'SE-2538',
        variant: 6,
        resource: 'Courses',
        endpoints: [
            'GET /',
            'GET /api/courses',
            'GET /api/courses/:id',
            'POST /api/courses',
            'PUT /api/courses/:id',
            'PATCH /api/courses/:id',
            'DELETE /api/courses/:id',
        ],
    });
}

export async function handleList(req, res, url) {
    const level = url.searchParams.get('level');
    const courses = await loadCourses();

    const result = level
        ? courses.filter((c) => String(c.level).toLowerCase() === level.toLowerCase())
        : courses;

    sendJson(res, 200, { count: result.length, data: result });
}

export async function handleGetOne(req, res, id) {
    const courses = await loadCourses();
    const course = courses.find((c) => c.id === id);

    if (!course) {
        return sendError(res, 404, 'Course not found');
    }

    sendJson(res, 200, { data: course });
}

export async function handleCreate(req, res) {
    const body = await readBody(req);
    const check = validateCourse(body, false);
    if (!check.ok) {
        return sendError(res, 400, 'Validation failed', check.errors);
    }

    const now = new Date().toISOString();
    const course = {
        id: crypto.randomUUID(),
        ...check.data,
        createdAt: now,
        updatedAt: now,
    };

    const courses = await loadCourses();
    courses.push(course);
    await saveCourses(courses);

    sendJson(res, 201, { data: course }, { Location: `/api/courses/${course.id}` });
}

export async function handleReplace(req, res, id) {
    const courses = await loadCourses();
    const idx = courses.findIndex((c) => c.id === id);
    if (idx === -1) {
        return sendError(res, 404, 'Course not found');
    }

    const body = await readBody(req);
    const check = validateCourse(body, false);
    if (!check.ok) {
        return sendError(res, 400, 'Validation failed', check.errors);
    }

    const updated = {
        id: courses[idx].id,
        ...check.data,
        createdAt: courses[idx].createdAt,
        updatedAt: new Date().toISOString(),
    };

    courses[idx] = updated;
    await saveCourses(courses);

    sendJson(res, 200, { data: updated });
}

export async function handlePatch(req, res, id) {
    const courses = await loadCourses();
    const idx = courses.findIndex((c) => c.id === id);
    if (idx === -1) {
        return sendError(res, 404, 'Course not found');
    }

    const body = await readBody(req);
    const check = validateCourse(body, true);
    if (!check.ok) {
        return sendError(res, 400, 'Validation failed', check.errors);
    }

    const updated = {
        ...courses[idx],
        ...check.data,
        id: courses[idx].id,
        createdAt: courses[idx].createdAt,
        updatedAt: new Date().toISOString(),
    };

    courses[idx] = updated;
    await saveCourses(courses);

    sendJson(res, 200, { data: updated });
}

export async function handleDelete(req, res, id) {
    const courses = await loadCourses();
    const idx = courses.findIndex((c) => c.id === id);
    if (idx === -1) {
        return sendError(res, 404, 'Course not found');
    }

    courses.splice(idx, 1);
    await saveCourses(courses);

    sendJson(res, 204, null);
}