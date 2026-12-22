import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { api, errorMessage } from '../api/client';
import { getSocket } from '../lib/socket';
import { useAppSelector } from '../store/hooks';
import { COLUMNS } from '../types';
import type { Priority, Task, TaskComment, TaskStatus, UserRef } from '../types';

interface Props {
  task: Task;
  people: UserRef[];
  canEdit: boolean;
  onClose: () => void;
  onSaved: (task: Task) => void;
  onDeleted: (id: string) => void;
}

export default function TaskModal({ task, people, canEdit, onClose, onSaved, onDeleted }: Props) {
  const me = useAppSelector((s) => s.auth.user);

  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description);
  const [status, setStatus] = useState<TaskStatus>(task.status);
  const [priority, setPriority] = useState<Priority>(task.priority);
  const [assignee, setAssignee] = useState(task.assignee?._id ?? '');
  const [dueDate, setDueDate] = useState(task.dueDate ? task.dueDate.slice(0, 10) : '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const [comments, setComments] = useState<TaskComment[]>([]);
  const [text, setText] = useState('');
  const [mentions, setMentions] = useState<UserRef[]>([]);

  // load comments, then keep them live
  useEffect(() => {
    api
      .get<{ comments: TaskComment[] }>(`/tasks/${task._id}/comments`)
      .then(({ data }) => setComments(data.comments))
      .catch((err) => setError(errorMessage(err)));

    const socket = getSocket();
    const onAdded = ({ comment }: { comment: TaskComment }) => {
      if (comment.task !== task._id) return;
      setComments((prev) => (prev.some((c) => c._id === comment._id) ? prev : [...prev, comment]));
    };
    socket.on('comment:added', onAdded);
    return () => {
      socket.off('comment:added', onAdded);
    };
  }, [task._id]);

  async function save(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const { data } = await api.patch<{ task: Task }>(`/tasks/${task._id}`, {
        title,
        description,
        status,
        priority,
        assignee: assignee || null,
        dueDate: dueDate || null,
      });
      onSaved(data.task);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!window.confirm('Delete this task?')) return;
    try {
      await api.delete(`/tasks/${task._id}`);
      onDeleted(task._id);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  function addMention(userId: string) {
    const person = people.find((p) => p._id === userId);
    if (!person) return;
    setText((t) => `${t}${t && !t.endsWith(' ') ? ' ' : ''}@${person.name} `);
    setMentions((m) => (m.some((x) => x._id === person._id) ? m : [...m, person]));
  }

  async function postComment(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setError('');
    try {
      // only keep mentions that are still in the text
      const ids = mentions.filter((m) => text.includes(`@${m.name}`)).map((m) => m._id);
      const { data } = await api.post<{ comment: TaskComment }>(`/tasks/${task._id}/comments`, {
        text,
        mentions: ids,
      });
      setComments((prev) => (prev.some((c) => c._id === data.comment._id) ? prev : [...prev, data.comment]));
      setText('');
      setMentions([]);
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  const input = 'w-full rounded-md border border-slate-300 px-3 py-2 outline-none focus:border-indigo-500 disabled:bg-slate-50';

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4" onClick={onClose}>
      <div className="my-8 w-full max-w-2xl rounded-xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-semibold">Task details</h3>
          <button onClick={onClose} className="text-2xl leading-none text-slate-400 hover:text-slate-700">
            &times;
          </button>
        </div>

        {error && <div className="mb-4 rounded bg-red-50 p-3 text-sm text-red-600">{error}</div>}

        <form onSubmit={save} className="space-y-4">
          <input required disabled={!canEdit} value={title} onChange={(e) => setTitle(e.target.value)} className={input} />
          <textarea
            rows={3}
            disabled={!canEdit}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Description"
            className={input}
          />

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">
              Status
              <select disabled={!canEdit} value={status} onChange={(e) => setStatus(e.target.value as TaskStatus)} className={input}>
                {COLUMNS.map((c) => (
                  <option key={c.status} value={c.status}>
                    {c.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              Priority
              <select disabled={!canEdit} value={priority} onChange={(e) => setPriority(e.target.value as Priority)} className={input}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </label>
            <label className="text-sm">
              Assignee
              <select disabled={!canEdit} value={assignee} onChange={(e) => setAssignee(e.target.value)} className={input}>
                <option value="">Unassigned</option>
                {people.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              Due date
              <input type="date" disabled={!canEdit} value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={input} />
            </label>
          </div>

          {canEdit && (
            <div className="flex justify-between">
              <button type="button" onClick={remove} className="rounded-md border border-red-300 px-3 py-2 text-sm text-red-600 hover:bg-red-50">
                Delete task
              </button>
              <button disabled={saving} className="rounded-md bg-indigo-600 px-5 py-2 font-medium text-white hover:bg-indigo-700 disabled:opacity-60">
                {saving ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          )}
        </form>

        <hr className="my-6" />

        <h4 className="mb-3 font-semibold">Comments</h4>
        <div className="mb-4 max-h-60 space-y-3 overflow-y-auto">
          {comments.length === 0 && <p className="text-sm text-slate-500">No comments yet.</p>}
          {comments.map((c) => (
            <div key={c._id} className="rounded-lg bg-slate-50 p-3">
              <div className="mb-1 flex items-center justify-between text-xs text-slate-500">
                <span className="font-medium text-slate-700">
                  {c.author.name} {c.author._id === me?.id && '(you)'}
                </span>
                <time>{new Date(c.createdAt).toLocaleString()}</time>
              </div>
              <p className="whitespace-pre-wrap text-sm">{c.text}</p>
            </div>
          ))}
        </div>

        {canEdit && (
          <form onSubmit={postComment} className="space-y-2">
            <textarea
              rows={2}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Write a comment..."
              className={input}
            />
            <div className="flex items-center justify-between">
              <select
                value=""
                onChange={(e) => addMention(e.target.value)}
                className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
              >
                <option value="">@ Mention someone</option>
                {people
                  .filter((p) => p._id !== me?.id)
                  .map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.name}
                    </option>
                  ))}
              </select>
              <button className="rounded-md bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-700">
                Comment
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}