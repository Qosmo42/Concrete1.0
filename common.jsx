import { useApp } from './store.jsx';
import { B, Card, PageHead, Stat, Row, I, Note } from './ui.jsx';

// "Tone::Label" renders as a badge, anything else as text
export const Cell = ({ v, strong }) => {
  if (v == null) return <span className="muted">—</span>;
  if (typeof v !== 'string') return v;
  if (v.includes('::')) { const [k, l] = v.split('::'); return <B k={k}>{l}</B>; }
  return <span className={strong ? 'strong' : ''}>{v}</span>;
};

// A consistent page for supporting sections: header, stats, a table and a side list
export function SimplePage({ crumb, title, sub, badge, actions, stats, note, table, side, children }) {
  return (
    <>
      <PageHead crumb={crumb} title={title} sub={sub} badge={badge}>{actions}</PageHead>
      {stats && <div className={'grid ' + (stats.length === 4 ? 'g4' : 'g3')}>{stats.map((s, i) => <Stat key={i} label={s[0]} value={s[1]} badge={s[2]} k={s[3]} icon={s[4]} />)}</div>}
      {note && <Note>{note}</Note>}
      <div className={side ? 'split' : 'col'}>
        <div className="col">
          {table && (
            <Card title={table.title} flush count={table.count}>
              <div className="tscroll"><table>
                <thead><tr>{table.cols.map((c) => <th key={c}>{c}</th>)}</tr></thead>
                <tbody>{table.rows.map((r, i) => <tr key={i} className={table.onRow ? 'click' : ''} onClick={table.onRow ? () => table.onRow(i) : undefined}>{r.map((v, j) => <td key={j}><Cell v={v} strong={j === 0} /></td>)}</tr>)}</tbody>
              </table></div>
            </Card>
          )}
          {children}
        </div>
        {side && (
          <Card title={side.title} flush>
            {side.items.map(([t, s, b], i) => (
              <Row key={i}><div style={{ flex: 1 }}><div className="strong">{t}</div>{s && <div className="small muted">{s}</div>}</div>{b && <Cell v={b} />}</Row>
            ))}
          </Card>
        )}
      </div>
    </>
  );
}

const HELP = {
  admin: [['Set up a new term', 'Dates, rules and Results Day'], ['Import students from a spreadsheet', 'CSV template and checks'], ['Assign teachers to classes', 'How teachers get their class lists'], ['Link a guardian', 'Invite codes and contact details']],
  teacher: [['Create an assignment', 'Questions, answer key and rules'], ['Mark long answers', 'Using the marking guide'], ['Handle an extension', 'Approve or decline fairly'], ['Reply to a result query', 'What the principal needs']],
  student: [['Answer long questions well', 'Show each step of your working'], ['Late work and penalties', 'What happens if you submit late'], ['Ask your teacher', 'About any answer, privately'], ['Exam eligibility', 'Why attendance matters for finals']],
  principal: [['Approve term results', 'What the flags mean'], ['Return results with notes', 'Send classes back to fix'], ['Decide on a changed mark', 'Evidence and outcomes'], ['Attendance exceptions', 'Medical notes and eligibility']],
  parent: [['Read the term report', 'Grades, comments and attendance'], ['Explain an absence', 'And send a doctor’s note'], ['Question a result', 'Within 7 days of Results Day'], ['Add another child', 'Using an invite code']],
};
export function Help() {
  const { S } = useApp();
  return (
    <SimplePage title="Help & guides" sub="Short guides for the things you do most">
      <Card flush>{HELP[S.role].map(([t, s], i) => <Row key={i}><span className="av" style={{ width: 36, height: 36, background: 'var(--gs)', color: 'var(--g)' }}><I n="book" s={17} /></span><div style={{ flex: 1 }}><div className="strong">{t}</div><div className="small muted">{s}</div></div><I n="chev" c="var(--i4)" /></Row>)}</Card>
    </SimplePage>
  );
}
