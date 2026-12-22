import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Code2,
  Palette,
  PlayCircle,
  SearchCheck,
  Video,
} from 'lucide-react';
import { api, resolveAssetUrl } from '../api';
import {
  COURSE_CATEGORIES,
  type Course,
  type CourseLesson,
} from '../types';

function toYouTubeEmbedUrl(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.hostname.includes('youtube.com')) {
      const v = u.searchParams.get('v');
      if (v) return `https://www.youtube.com/embed/${v}`;
    }
    if (u.hostname.includes('youtu.be')) {
      const id = u.pathname.replace('/', '');
      if (id) return `https://www.youtube.com/embed/${id}`;
    }
  } catch {
    return null;
  }
  return null;
}

const CATEGORY_META: Record<
  string,
  { badge: string; icon: typeof Palette }
> = {
  'Web Design': {
    badge: 'bg-pink-50 text-pink-700 border-pink-200',
    icon: Palette,
  },
  SEO: {
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    icon: SearchCheck,
  },
  'Web Development': {
    badge: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    icon: Code2,
  },
};

export const CoursesView: React.FC = () => {
  const [courses, setCourses] = useState<Course[]>([]);
  const [completedIds, setCompletedIds] = useState<Set<string>>(new Set());
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [activeCourseId, setActiveCourseId] = useState<string | null>(null);
  const [activeLessonId, setActiveLessonId] = useState<string | null>(null);
  const [expandedModules, setExpandedModules] = useState<Set<string>>(
    new Set()
  );
  const [loading, setLoading] = useState(true);

  const loadCourses = useCallback(async () => {
    try {
      const res = await api.getCourses();
      setCourses(res.courses.filter((c) => c.published));
      setCompletedIds(new Set(res.completedLessonIds));
    } catch (err) {
      console.error('Failed to load courses:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCourses();
  }, [loadCourses]);

  const filteredCourses = useMemo(
    () =>
      categoryFilter === 'All'
        ? courses
        : courses.filter((c) => c.category === categoryFilter),
    [courses, categoryFilter]
  );

  const activeCourse = useMemo(
    () => courses.find((c) => c.id === activeCourseId) || null,
    [courses, activeCourseId]
  );

  const allCourseLessons = useMemo(() => {
    if (!activeCourse) return [];
    return activeCourse.modules.flatMap((m) => m.lessons);
  }, [activeCourse]);

  const activeLesson: CourseLesson | null = useMemo(() => {
    if (!activeCourse) return null;
    return (
      allCourseLessons.find((l) => l.id === activeLessonId) ||
      allCourseLessons[0] ||
      null
    );
  }, [activeCourse, allCourseLessons, activeLessonId]);

  const openCourse = (course: Course) => {
    setActiveCourseId(course.id);
    setExpandedModules(new Set(course.modules.map((m) => m.id)));
    const firstLesson = course.modules[0]?.lessons[0];
    setActiveLessonId(firstLesson ? firstLesson.id : null);
  };

  const handleToggleComplete = async (lessonId: string) => {
    const res = await api.toggleLessonComplete(lessonId);
    setCompletedIds((prev) => {
      const next = new Set(prev);
      if (res.completed) next.add(lessonId);
      else next.delete(lessonId);
      return next;
    });
  };

  if (loading) {
    return (
      <div className="flex h-48 items-center justify-center text-sm text-slate-500">
        Loading Big Boss Academy Courses...
      </div>
    );
  }

  // Classroom View when a course is selected
  if (activeCourse) {
    const ytEmbed = activeLesson?.videoUrl
      ? toYouTubeEmbedUrl(activeLesson.videoUrl)
      : null;
    const isCompleted = activeLesson
      ? completedIds.has(activeLesson.id)
      : false;

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setActiveCourseId(null)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
            All Courses
          </button>
          <span
            className={`rounded-full border px-3 py-1 text-xs font-bold ${
              CATEGORY_META[activeCourse.category]?.badge ||
              'bg-sky-50 text-sky-700 border-sky-200'
            }`}
          >
            {activeCourse.category}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Video Player + Lesson Details */}
          <div className="lg:col-span-2 space-y-4">
            <div className="overflow-hidden rounded-3xl border border-slate-200 bg-slate-900 shadow-lg">
              {activeLesson?.videoUrl ? (
                ytEmbed ? (
                  <iframe
                    src={ytEmbed}
                    title={activeLesson.title}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    className="aspect-video w-full"
                  />
                ) : (
                  <video
                    key={activeLesson.videoUrl}
                    src={resolveAssetUrl(activeLesson.videoUrl)}
                    controls
                    playsInline
                    className="aspect-video w-full bg-black"
                  />
                )
              ) : (
                <div className="flex aspect-video flex-col items-center justify-center gap-2 p-6 text-center text-slate-300">
                  <Video className="h-10 w-10 text-sky-400" />
                  <p className="text-sm font-bold text-white">
                    {activeLesson?.title || activeCourse.title}
                  </p>
                  <p className="max-w-md text-xs text-slate-400">
                    No video uploaded for this class yet. Upload an MP4/WebM video or paste a YouTube link in{' '}
                    <strong>Admin Panel → Courses &amp; Video Upload</strong>.
                  </p>
                </div>
              )}
            </div>

            {activeLesson && (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-900">
                      {activeLesson.title}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {activeCourse.title} • Duration: {activeLesson.duration}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleToggleComplete(activeLesson.id)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
                      isCompleted
                        ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                        : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {isCompleted ? 'Completed' : 'Mark Complete'}
                  </button>
                </div>
                {activeLesson.description && (
                  <p className="text-sm text-slate-600">
                    {activeLesson.description}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Course Modules Syllabus */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3 h-fit">
            <h3 className="text-sm font-extrabold text-[#0B2545]">
              Course Modules
            </h3>
            <div className="space-y-2">
              {activeCourse.modules.map((mod) => {
                const isOpen = expandedModules.has(mod.id);
                return (
                  <div
                    key={mod.id}
                    className="overflow-hidden rounded-xl border border-slate-200"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setExpandedModules((prev) => {
                          const next = new Set(prev);
                          if (next.has(mod.id)) next.delete(mod.id);
                          else next.add(mod.id);
                          return next;
                        });
                      }}
                      className="flex w-full items-center justify-between bg-slate-50 px-3 py-2.5 text-left text-xs font-bold text-slate-800"
                    >
                      <span>{mod.title}</span>
                      {isOpen ? (
                        <ChevronDown className="h-4 w-4 shrink-0" />
                      ) : (
                        <ChevronRight className="h-4 w-4 shrink-0" />
                      )}
                    </button>
                    {isOpen && (
                      <div className="divide-y divide-slate-100">
                        {mod.lessons.map((lesson) => {
                          const active = activeLesson?.id === lesson.id;
                          const done = completedIds.has(lesson.id);
                          return (
                            <button
                              key={lesson.id}
                              type="button"
                              onClick={() => setActiveLessonId(lesson.id)}
                              className={`flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-xs transition ${
                                active
                                  ? 'bg-sky-50 font-bold text-blue-700'
                                  : 'bg-white text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                {done ? (
                                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                                ) : (
                                  <Circle className="h-4 w-4 shrink-0 text-slate-300" />
                                )}
                                <span className="truncate">{lesson.title}</span>
                              </span>
                              <span className="shrink-0 text-[10px] text-slate-400">
                                {lesson.duration}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Course Catalog View
  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="rounded-3xl bg-gradient-to-br from-[#0B2545] via-[#133866] to-[#1E88E5] p-6 text-white shadow-md">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="flex items-center gap-2 text-xl font-extrabold">
              <BookOpen className="h-6 w-6 text-sky-200" />
              Big Boss Digital Marketing Academy
            </h1>
            <p className="mt-1 text-xs text-sky-100 sm:text-sm">
              Structured Courses for Web Design, SEO &amp; Full-Stack Web Development
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {['All', ...COURSE_CATEGORIES].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  categoryFilter === cat
                    ? 'bg-white text-[#0B2545]'
                    : 'bg-white/15 text-white hover:bg-white/25'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Course Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {filteredCourses.map((course) => {
          const totalLessons = course.modules.reduce(
            (s, m) => s + m.lessons.length,
            0
          );
          const doneLessons = course.modules.reduce(
            (s, m) =>
              s + m.lessons.filter((l) => completedIds.has(l.id)).length,
            0
          );
          const pct =
            totalLessons > 0
              ? Math.round((doneLessons / totalLessons) * 100)
              : 0;
          const meta = CATEGORY_META[course.category] || {
            badge: 'bg-sky-50 text-sky-700 border-sky-200',
            icon: BookOpen,
          };
          const Icon = meta.icon;

          return (
            <div
              key={course.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-blue-300"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${meta.badge}`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {course.category}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-400">
                    {course.level}
                  </span>
                </div>

                <h2 className="mt-3 text-base font-extrabold text-slate-900">
                  {course.title}
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  {course.description}
                </p>

                <div className="mt-4 flex items-center gap-3 text-xs font-semibold text-slate-500">
                  <span>{course.modules.length} Modules</span>
                  <span>•</span>
                  <span>{totalLessons} Classes</span>
                </div>

                {/* Progress Bar */}
                <div className="mt-3">
                  <div className="mb-1 flex justify-between text-[11px] font-semibold text-slate-500">
                    <span>Progress</span>
                    <span>
                      {doneLessons}/{totalLessons} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-[#1E88E5] transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => openCourse(course)}
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#0B2545] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#133866]"
              >
                <PlayCircle className="h-4 w-4" />
                Watch Classes
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
