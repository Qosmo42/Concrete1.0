import { useState } from 'react';
import { Check, Copy, ExternalLink, Mail, Send } from 'lucide-react';
import { PROFILE } from '../data/portfolioData';
import { useReveal } from '../hooks/useReveal';
import { GitHubIcon, LinkedInIcon } from './BrandIcons';
import SectionHeader from './SectionHeader';

const INITIAL_HISTORY = [
  {
    cmd: 'whoami',
    output: [
      'Munazza - Aspiring Software Engineer',
      'Backend-Focused Full Stack Developer · PVPSIT CSE 2028',
    ],
  },
  {
    cmd: 'connect --with-munazza',
    output: ['Channels ready. Use the message composer or connect directly below.'],
  },
];

const COMMAND_RESPONSES = {
  whoami: [
    'Munazza - Aspiring Software Engineer',
    `Full Name: ${PROFILE.fullName}`,
    `Role: ${PROFILE.role}`,
  ],
  education: [
    PROFILE.education.degree,
    PROFILE.education.college,
    `Expected Graduation: ${PROFILE.education.graduationYear}`,
  ],
  stack: [
    'Languages: Java, Python, JavaScript',
    'Backend: Node.js, Express.js, Java Servlets, Spring Framework, REST APIs',
    'Data: MySQL, MongoDB | Frontend: HTML, CSS, React.js',
  ],
  links: [
    `GitHub   -> ${PROFILE.socials.github.url}`,
    `LinkedIn -> ${PROFILE.socials.linkedin.url}`,
    `Email    -> ${PROFILE.socials.email.address}`,
  ],
  help: ['Available commands: whoami, education, stack, links, clear'],
};

export default function ContactSection() {
  const { ref, isVisible } = useReveal();
  const [history, setHistory] = useState(INITIAL_HISTORY);
  const [commandInput, setCommandInput] = useState('');
  const [formState, setFormState] = useState({ name: '', email: '', message: '' });
  const [errorMsg, setErrorMsg] = useState('');
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const [copiedEmail, setCopiedEmail] = useState(false);

  const runCommand = (rawCmd) => {
    const clean = rawCmd.trim().toLowerCase();
    if (!clean) return;

    if (clean === 'clear') {
      setHistory(INITIAL_HISTORY);
      return;
    }

    if (clean === 'connect --with-munazza') {
      setHistory((prev) => [
        ...prev,
        {
          cmd: rawCmd.trim(),
          output: ['Composer active on the right pane. Fill Name, Email, and Message.'],
        },
      ]);
      return;
    }

    const response = COMMAND_RESPONSES[clean] || [
      `zsh: command not found: ${clean}`,
      'Try: whoami, education, stack, links, help, clear',
    ];
    setHistory((prev) => [...prev, { cmd: rawCmd.trim(), output: response }]);
  };

  const handleTerminalSubmit = (e) => {
    e.preventDefault();
    if (!commandInput.trim()) return;
    runCommand(commandInput);
    setCommandInput('');
  };

  const validateForm = () => {
    const name = formState.name.trim();
    const email = formState.email.trim();
    const message = formState.message.trim();

    if (!name || !email || !message) {
      setErrorMsg('Please fill in your name, email, and message.');
      setFeedbackMsg('');
      return null;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      setErrorMsg('Please enter a valid email address.');
      setFeedbackMsg('');
      return null;
    }

    setErrorMsg('');
    return { name, email, message };
  };

  const handleMailtoSubmit = (e) => {
    e.preventDefault();
    const valid = validateForm();
    if (!valid) return;

    const subject = encodeURIComponent(`Portfolio Inquiry from ${valid.name}`);
    const body = encodeURIComponent(
      `Name: ${valid.name}\nEmail: ${valid.email}\n\nMessage:\n${valid.message}`
    );
    window.location.href = `mailto:${PROFILE.socials.email.address}?subject=${subject}&body=${body}`;
    setFeedbackMsg('Email draft opened in your default mail client.');
  };

  const handleCopyMessage = async () => {
    const valid = validateForm();
    if (!valid) return;

    const formatted = `To: ${PROFILE.socials.email.address}\nFrom: ${valid.name} <${valid.email}>\n\n${valid.message}`;
    try {
      await navigator.clipboard.writeText(formatted);
      setFeedbackMsg('Copied formatted message & recipient address to clipboard.');
    } catch {
      setErrorMsg('Clipboard access was unavailable. You can use "Open Email Draft" instead.');
    }
  };

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(PROFILE.socials.email.address);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 2000);
    } catch {
      setCopiedEmail(false);
    }
  };

  return (
    <section id="contact" className="section">
      <div className="container">
        <SectionHeader
          eyebrow="06 // Contact"
          title="Open a terminal session."
          subtitle="Always open to software engineering internship opportunities, backend collaborations, and technical discussions."
        />

        <div ref={ref} className={`terminal-window reveal ${isVisible ? 'is-visible' : ''}`}>
          <div className="terminal-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div className="window-dots" aria-hidden="true">
                <span className="window-dot red" />
                <span className="window-dot yellow" />
                <span className="window-dot green" />
              </div>
              <span className="terminal-title">bash — munazza@pvpsit:~/connect</span>
            </div>

            <div className="terminal-quick-cmds" aria-label="Quick terminal commands">
              {['whoami', 'education', 'stack', 'links', 'clear'].map((cmd) => (
                <button
                  key={cmd}
                  type="button"
                  className="terminal-cmd-pill"
                  onClick={() => runCommand(cmd)}
                >
                  $ {cmd}
                </button>
              ))}
            </div>
          </div>

          <div className="terminal-body">
            <div className="terminal-console" aria-live="polite">
              {history.map((entry, idx) => (
                <div key={`${entry.cmd}-${idx}`} className="terminal-entry">
                  <div className="terminal-prompt-line">
                    <span className="prompt-symbol">$</span>
                    <span>{entry.cmd}</span>
                  </div>
                  <div className="terminal-output">
                    {entry.output.map((line) => (
                      <div key={line}>{line}</div>
                    ))}
                  </div>
                </div>
              ))}

              <div className="terminal-links-stack">
                <a
                  href={PROFILE.socials.github.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="terminal-contact-link"
                >
                  <span className="terminal-contact-left">
                    <GitHubIcon size={16} />
                    <span className="terminal-contact-value">
                      GitHub · {PROFILE.socials.github.handle}
                    </span>
                  </span>
                  <ExternalLink size={14} aria-hidden="true" />
                </a>

                <a
                  href={PROFILE.socials.linkedin.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="terminal-contact-link"
                >
                  <span className="terminal-contact-left">
                    <LinkedInIcon size={16} />
                    <span className="terminal-contact-value">
                      LinkedIn · {PROFILE.socials.linkedin.handle}
                    </span>
                  </span>
                  <ExternalLink size={14} aria-hidden="true" />
                </a>

                <div className="terminal-contact-link">
                  <a
                    href={`mailto:${PROFILE.socials.email.address}`}
                    className="terminal-contact-left terminal-email-link"
                    aria-label={`Email ${PROFILE.socials.email.address}`}
                  >
                    <Mail size={16} aria-hidden="true" />
                    <span className="terminal-contact-value">{PROFILE.socials.email.address}</span>
                  </a>
                  <button
                    type="button"
                    className="terminal-cmd-pill"
                    onClick={handleCopyEmail}
                    aria-label="Copy email address"
                    title={copiedEmail ? 'Copied!' : 'Copy email address'}
                  >
                    {copiedEmail ? <Check size={12} /> : <Copy size={12} />}
                  </button>
                </div>
              </div>

              <form className="terminal-interactive-row" onSubmit={handleTerminalSubmit}>
                <label htmlFor="terminal-cmd-input" className="prompt-symbol">
                  $
                </label>
                <input
                  id="terminal-cmd-input"
                  type="text"
                  className="terminal-cmd-input"
                  placeholder="Type a command (help, whoami, links)..."
                  value={commandInput}
                  onChange={(e) => setCommandInput(e.target.value)}
                  autoComplete="off"
                />
              </form>
            </div>

            <div className="terminal-form-pane">
              <div className="terminal-form-header">
                <span className="prompt-symbol">$ </span>
                <span>connect --with-munazza</span>
              </div>

              <form className="terminal-form" onSubmit={handleMailtoSubmit} noValidate>
                <div className="terminal-field">
                  <label htmlFor="contact-name" className="terminal-label">
                    --name
                  </label>
                  <input
                    id="contact-name"
                    type="text"
                    className="terminal-input"
                    placeholder="Your name"
                    value={formState.name}
                    onChange={(e) => setFormState((prev) => ({ ...prev, name: e.target.value }))}
                    required
                  />
                </div>

                <div className="terminal-field">
                  <label htmlFor="contact-email" className="terminal-label">
                    --email
                  </label>
                  <input
                    id="contact-email"
                    type="email"
                    className="terminal-input"
                    placeholder="you@example.com"
                    value={formState.email}
                    onChange={(e) => setFormState((prev) => ({ ...prev, email: e.target.value }))}
                    required
                  />
                </div>

                <div className="terminal-field">
                  <label htmlFor="contact-message" className="terminal-label">
                    --message
                  </label>
                  <textarea
                    id="contact-message"
                    className="terminal-textarea"
                    placeholder="Write a message about an internship, project, or collaboration..."
                    value={formState.message}
                    onChange={(e) =>
                      setFormState((prev) => ({ ...prev, message: e.target.value }))
                    }
                    required
                  />
                </div>

                {errorMsg ? (
                  <div className="form-error" role="alert">
                    [error] {errorMsg}
                  </div>
                ) : null}

                {feedbackMsg ? (
                  <div className="form-feedback" role="status">
                    [ok] {feedbackMsg}
                  </div>
                ) : null}

                <div className="terminal-form-actions">
                  <button type="submit" className="btn btn-primary">
                    <Send size={15} aria-hidden="true" />
                    Open Email Draft
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={handleCopyMessage}
                  >
                    <Copy size={15} aria-hidden="true" />
                    Copy Message
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
