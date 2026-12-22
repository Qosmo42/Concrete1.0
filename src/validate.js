const LEVELS = ['beginner', 'intermediate', 'advanced'];

export function validateCourse(body, isPatch = false) {
    const errors = [];
    const data = {};

    const needTitle = !isPatch || 'title' in body;
    const needInstructor = !isPatch || 'instructor' in body;
    const needLevel = !isPatch || 'level' in body;
    const needCredits = !isPatch || 'credits' in body;

    if (needTitle) {
        if (typeof body.title !== 'string' || body.title.trim() === '') {
            errors.push('title is required');
        } else {
            data.title = body.title.trim();
        }
    }

    if (needInstructor) {
        if (typeof body.instructor !== 'string' || body.instructor.trim() === '') {
            errors.push('instructor is required');
        } else {
            data.instructor = body.instructor.trim();
        }
    }

    if (needLevel) {
        if (typeof body.level !== 'string' || !LEVELS.includes(body.level)) {
            errors.push('level must be one of: beginner, intermediate, advanced');
        } else {
            data.level = body.level;
        }
    }

    if (needCredits) {
        if (!Number.isInteger(body.credits) || body.credits < 1 || body.credits > 10) {
            errors.push('credits must be an integer between 1 and 10');
        } else {
            data.credits = body.credits;
        }
    }

    return { ok: errors.length === 0, errors, data };
}