import { useEffect, useState } from 'react';
import { Database, Layers, Server } from 'lucide-react';

const ARCHITECTURE_VIEWS = [
  {
    id: 'java',
    label: 'Spring Boot API',
    route: 'GET /api/v1/requests',
    status: '200 OK · JSON',
    activeStep: 1,
    code: `@RestController
@RequestMapping("/api/v1/requests")
public class RequestController {

  private final RequestService service;

  @GetMapping
  public ResponseEntity<List<BloodRequest>> listUrgent() {
    return ResponseEntity.ok(service.findPrioritized());
  }
}`,
    footerLeft: 'Java · Spring Framework',
    footerRight: 'Controller -> Service -> Repository',
  },
  {
    id: 'node',
    label: 'Express Route',
    route: 'POST /api/links/shorten',
    status: '201 Created',
    activeStep: 0,
    code: `router.post('/shorten', validateUrl, async (req, res) => {
  const { longUrl } = req.body;
  const shortCode = generateCode(7);

  await db.query(
    'INSERT INTO links (code, target_url) VALUES (?, ?)',
    [shortCode, longUrl]
  );

  return res.status(201).json({ shortCode });
});`,
    footerLeft: 'Node.js · Express.js',
    footerRight: 'Middleware -> Validation -> SQL Pool',
  },
  {
    id: 'schema',
    label: 'Data Layer',
    route: 'MySQL / MongoDB',
    status: 'Indexed · Relational',
    activeStep: 2,
    code: `CREATE TABLE links (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  code VARCHAR(12) NOT NULL UNIQUE,
  target_url TEXT NOT NULL,
  clicks INT UNSIGNED DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);`,
    footerLeft: 'MySQL & MongoDB',
    footerRight: 'Normalized Tables & Role Collections',
  },
];

const PIPELINE_NODES = [
  {
    title: 'Client & Auth',
    sub: 'REST Request + Role Guard',
    icon: Layers,
  },
  {
    title: 'API Service',
    sub: 'Java / Express Business Logic',
    icon: Server,
  },
  {
    title: 'Data Store',
    sub: 'MySQL / MongoDB Persistence',
    icon: Database,
  },
];

export default function BackendFlowVisual() {
  const [selectedTab, setSelectedTab] = useState('java');
  const [pulseStep, setPulseStep] = useState(0);

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => {
      setPulseStep((prev) => (prev + 1) % PIPELINE_NODES.length);
    }, 2200);
    return () => clearInterval(timer);
  }, []);

  const currentView =
    ARCHITECTURE_VIEWS.find((view) => view.id === selectedTab) || ARCHITECTURE_VIEWS[0];

  return (
    <div className="backend-visual-card" aria-label="Interactive backend architecture preview">
      <div className="backend-visual-topbar">
        <div className="window-dots" aria-hidden="true">
          <span className="window-dot red" />
          <span className="window-dot yellow" />
          <span className="window-dot green" />
        </div>
        <span className="visual-title">{currentView.route}</span>
        <span className="http-badge">{currentView.status}</span>
      </div>

      <div className="pipeline-nodes" role="list" aria-label="Request lifecycle stages">
        {PIPELINE_NODES.map((node, index) => {
          const Icon = node.icon;
          const isHighlighted = index === pulseStep || index === currentView.activeStep;
          return (
            <div
              key={node.title}
              role="listitem"
              className={`pipeline-node ${isHighlighted ? 'is-active' : ''}`}
            >
              <div className="pipeline-node-header">
                <Icon size={14} aria-hidden="true" />
                <span>{node.title}</span>
              </div>
              <div className="pipeline-node-sub">{node.sub}</div>
            </div>
          );
        })}
      </div>

      <div className="pipeline-stream" aria-hidden="true">
        <span className="pipeline-stream-bar" />
      </div>

      <div className="visual-tabs" role="tablist" aria-label="Backend stack examples">
        {ARCHITECTURE_VIEWS.map((view) => (
          <button
            key={view.id}
            type="button"
            role="tab"
            aria-selected={selectedTab === view.id}
            className={`visual-tab-btn ${selectedTab === view.id ? 'is-active' : ''}`}
            onClick={() => setSelectedTab(view.id)}
          >
            {view.label}
          </button>
        ))}
      </div>

      <pre className="code-preview-box">
        <code>{currentView.code}</code>
      </pre>

      <div className="code-preview-footer">
        <span>{currentView.footerLeft}</span>
        <span>{currentView.footerRight}</span>
      </div>
    </div>
  );
}
