'use client'

import { useState, type FormEvent } from 'react'
import { ServerCog, Trash2 } from 'lucide-react'

type DhcpPool = { id: number; name: string; network: string; mask: string; gateway: string; startIp: string }
type ServiceEntry = { id: number; [key: string]: string | number }
type ServerService = { name: string; description: string; fields: { key: string; label: string; placeholder: string }[]; columns: { key: string; label: string }[] }

const services: ServerService[] = [
  { name: 'HTTP/HTTPS', description: 'Web server · ports 80 / 443', fields: [{ key: 'name', label: 'File name', placeholder: 'index.html' }, { key: 'content', label: 'Page content', placeholder: '<h1>Welcome to the lab</h1>' }], columns: [{ key: 'name', label: 'File name' }, { key: 'content', label: 'Content preview' }] },
  { name: 'DHCP', description: 'IPv4 address assignment', fields: [], columns: [] },
  { name: 'TFTP', description: 'Trivial file transfer · port 69', fields: [{ key: 'name', label: 'File name', placeholder: 'router-config.txt' }, { key: 'content', label: 'File content', placeholder: 'hostname Router0' }], columns: [{ key: 'name', label: 'File name' }, { key: 'content', label: 'Content preview' }] },
  { name: 'DNS', description: 'Domain name resolution · port 53', fields: [{ key: 'name', label: 'Domain name', placeholder: 'www.lab.local' }, { key: 'type', label: 'Record type', placeholder: 'A' }, { key: 'address', label: 'Address', placeholder: '192.168.1.10' }], columns: [{ key: 'name', label: 'Domain name' }, { key: 'type', label: 'Type' }, { key: 'address', label: 'Address' }] },
  { name: 'SYSLOG', description: 'Centralized event logging · port 514', fields: [], columns: [{ key: 'time', label: 'Time' }, { key: 'source', label: 'Source' }, { key: 'message', label: 'Message' }] },
  { name: 'NTP', description: 'Network time synchronization · port 123', fields: [{ key: 'peer', label: 'NTP peer', placeholder: '192.168.1.1' }, { key: 'version', label: 'Version', placeholder: '4' }], columns: [{ key: 'peer', label: 'Peer address' }, { key: 'version', label: 'Version' }] },
  { name: 'FTP', description: 'File transfer · ports 20 / 21', fields: [{ key: 'username', label: 'Username', placeholder: 'ftpuser' }, { key: 'password', label: 'Password', placeholder: 'Simulated password' }, { key: 'permission', label: 'Permission', placeholder: 'Read / Write' }], columns: [{ key: 'username', label: 'Username' }, { key: 'permission', label: 'Permission' }] },
  { name: 'SNMP', description: 'Network monitoring · port 161', fields: [{ key: 'community', label: 'Community', placeholder: 'public' }, { key: 'manager', label: 'Manager address', placeholder: '192.168.1.5' }, { key: 'version', label: 'Version', placeholder: '2c' }], columns: [{ key: 'community', label: 'Community' }, { key: 'manager', label: 'Manager' }, { key: 'version', label: 'Version' }] },
]

const initialDraft = { name: '', network: '', mask: '255.255.255.0', gateway: '', startIp: '' }

export function ServerServices({
  serverServices = {}, dhcpPools = [], serviceEntries = {}, onChange,
}: {
  serverServices?: Record<string, boolean>
  dhcpPools?: DhcpPool[]
  serviceEntries?: Record<string, ServiceEntry[]>
  onChange: (changes: { serverServices?: Record<string, boolean>; dhcpPools?: DhcpPool[]; serviceEntries?: Record<string, ServiceEntry[]> }) => void
}) {
  const [selectedService, setSelectedService] = useState('HTTP/HTTPS')
  const [dhcpDraft, setDhcpDraft] = useState(initialDraft)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const [editingFile, setEditingFile] = useState<number | null>(null)
  const [editContent, setEditContent] = useState('')
  const service = services.find((item) => item.name === selectedService) ?? services[0]
  const entries = serviceEntries[selectedService] ?? []
  const enabled = service.name === 'HTTP/HTTPS'
    ? Boolean(serverServices.HTTP || serverServices.HTTPS)
    : Boolean(serverServices[service.name])
  const updateEntries = (next: ServiceEntry[]) => onChange({ serviceEntries: { ...serviceEntries, [service.name]: next } })
  const toggleService = (name: string) => onChange({ serverServices: { ...serverServices, [name]: !serverServices[name] } })
  const addEntry = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const entry = Object.fromEntries(service.fields.map((field) => [field.key, (draft[field.key] ?? '').trim()]))
    if (service.name === 'SYSLOG') return
    const newEntry = { id: Date.now(), ...entry }
    setDraft({})
    onChange({
      ...(service.name === 'HTTP/HTTPS' ? {} : { serverServices: { ...serverServices, [service.name]: true } }),
      serviceEntries: { ...serviceEntries, [service.name]: [...entries, newEntry] },
    })
  }

  return <section className="desktop-app-card server-services-card">
    <div className="desktop-app-heading"><ServerCog size={22} /><div><h2>Server services</h2><p>Configure and run simulated services on this server.</p></div></div>
    <div className="services-workbench">
      <nav className="services-nav" aria-label="Server services"><h3>Services</h3>{services.map((item) => <button key={item.name} className={selectedService === item.name ? 'selected' : ''} onClick={() => { setSelectedService(item.name); setDraft({}); setEditingFile(null) }}><span>{item.name}</span><i className={(item.name === 'HTTP/HTTPS' ? serverServices.HTTP || serverServices.HTTPS : serverServices[item.name]) ? 'on' : ''} /></button>)}</nav>
      <div className="service-config-panel"><header className="service-config-heading"><div><span className="service-eyebrow">SERVER CONFIGURATION</span><h3>{service.name}</h3><p>{service.description}</p></div>{service.name === 'HTTP/HTTPS' ? <div className="web-service-switches">{(['HTTP', 'HTTPS'] as const).map((name) => { const isOn = Boolean(serverServices[name]); return <label className="service-power" key={name}><span>{name}</span><button type="button" role="switch" aria-checked={isOn} aria-label={`Turn ${name} ${isOn ? 'off' : 'on'}`} className={`service-toggle ${isOn ? 'service-enabled' : ''}`} onClick={() => toggleService(name)}><span /></button><small>{isOn ? 'On' : 'Off'}</small></label> })}</div> : <label className="service-power"><span>{enabled ? 'On' : 'Off'}</span><button type="button" role="switch" aria-checked={enabled} aria-label={`Turn ${service.name} ${enabled ? 'off' : 'on'}`} className={`service-toggle ${enabled ? 'service-enabled' : ''}`} onClick={() => toggleService(service.name)}><span /></button></label>}</header>
        {service.name === 'DHCP' ? <section className="service-detail"><div className="service-detail-title"><div><h4>Address pools</h4><p>Set the subnet, gateway, and first address handed to clients.</p></div><span>{dhcpPools.length} POOLS</span></div><form className="service-entry-form dhcp-service-form" onSubmit={(event) => { event.preventDefault(); const pool = { id: Date.now(), ...dhcpDraft, name: dhcpDraft.name.trim() }; onChange({ dhcpPools: [...dhcpPools, pool], serverServices: { ...serverServices, DHCP: true } }); setDhcpDraft(initialDraft) }}><label>Pool name<input required value={dhcpDraft.name} placeholder="Office-LAN" onChange={(event) => setDhcpDraft({ ...dhcpDraft, name: event.target.value })} /></label><label>Network<input required value={dhcpDraft.network} placeholder="192.168.1.0" onChange={(event) => setDhcpDraft({ ...dhcpDraft, network: event.target.value })} /></label><label>Subnet mask<input required value={dhcpDraft.mask} onChange={(event) => setDhcpDraft({ ...dhcpDraft, mask: event.target.value })} /></label><label>Default gateway<input value={dhcpDraft.gateway} placeholder="192.168.1.1" onChange={(event) => setDhcpDraft({ ...dhcpDraft, gateway: event.target.value })} /></label><label>Starting address<input required value={dhcpDraft.startIp} placeholder="192.168.1.100" onChange={(event) => setDhcpDraft({ ...dhcpDraft, startIp: event.target.value })} /></label><button className="desktop-apply-button" type="submit">Add pool</button></form>{dhcpPools.map((pool) => <div className="service-entry-row" key={pool.id}><span><strong>{pool.name}</strong><small>{pool.network} / {pool.mask} · starts {pool.startIp}{pool.gateway ? ` · gateway ${pool.gateway}` : ''}</small></span><button aria-label={`Delete ${pool.name} DHCP pool`} onClick={() => onChange({ dhcpPools: dhcpPools.filter((item) => item.id !== pool.id) })}><Trash2 size={15} /></button></div>)}</section> : service.name === 'SYSLOG' ? <section className="service-detail"><div className="service-detail-title"><div><h4>Message log</h4><p>Events sent to this server by simulated devices.</p></div><button className="service-small-button" onClick={() => updateEntries([])}>Clear log</button></div>{entries.length ? entries.map((entry) => <div className="service-entry-row" key={entry.id}><span><strong>{String(entry.source ?? 'Router0')}</strong><small>{String(entry.time ?? 'Now')} · {String(entry.message ?? 'Interface state changed')}</small></span></div>) : <p className="service-empty">No events received. Enable Syslog and send device events to this server.</p>}</section> : <section className="service-detail"><div className="service-detail-title"><div><h4>{service.name === 'HTTP/HTTPS' || service.name === 'TFTP' ? 'File manager' : service.name === 'DNS' ? 'Resource records' : service.name === 'FTP' ? 'FTP accounts' : service.name === 'NTP' ? 'Time peers' : 'Configuration entries'}</h4><p>{service.name === 'HTTP/HTTPS' || service.name === 'TFTP' ? 'Create and manage files hosted by this service.' : service.name === 'DNS' ? 'Map hostnames to addresses on your lab network.' : 'Add and manage service configuration.'}</p></div><span>{entries.length} ITEMS</span></div>
          {service.fields.length > 0 && <form className="service-entry-form" onSubmit={addEntry}>{service.fields.map((field) => <label key={field.key}>{field.label}<input required value={draft[field.key] ?? ''} placeholder={field.placeholder} onChange={(event) => setDraft({ ...draft, [field.key]: event.target.value })} /></label>)}<button className="desktop-apply-button" type="submit">{service.name === 'HTTP/HTTPS' || service.name === 'TFTP' ? 'New file' : service.name === 'DNS' ? 'Add record' : service.name === 'FTP' ? 'Add account' : service.name === 'NTP' ? 'Add peer' : 'Add entry'}</button></form>}
          {entries.length > 0 && <div className="service-table-wrap"><table className="service-table"><thead><tr>{service.columns.map((column) => <th key={column.key}>{column.label}</th>)}<th>Manage</th></tr></thead><tbody>{entries.map((entry) => <tr key={entry.id}>{service.columns.map((column) => <td key={column.key}>{editingFile === entry.id && column.key === 'content' ? <textarea aria-label="Edit file content" value={editContent} onChange={(event) => setEditContent(event.target.value)} /> : String(entry[column.key] ?? '')}</td>)}<td className="service-table-actions">{(service.name === 'HTTP/HTTPS' || service.name === 'TFTP') && <button className="service-small-button" onClick={() => { if (editingFile === entry.id) { updateEntries(entries.map((item) => item.id === entry.id ? { ...item, content: editContent } : item)); setEditingFile(null) } else { setEditingFile(entry.id); setEditContent(String(entry.content ?? '')) } }}>{editingFile === entry.id ? 'Save' : 'Edit'}</button>}<button className="service-icon-button" aria-label={`Delete ${String(entry.name ?? entry.username ?? entry.peer ?? 'entry')}`} onClick={() => updateEntries(entries.filter((item) => item.id !== entry.id))}><Trash2 size={14} /></button></td></tr>)}</tbody></table></div>}
          {entries.length === 0 && <p className="service-empty">No {service.name.toLowerCase()} entries configured yet.</p>}
        </section>}
      </div>
    </div>
  </section>
}
