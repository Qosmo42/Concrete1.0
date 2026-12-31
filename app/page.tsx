'use client'

import { useMemo, useRef, useState, type FormEvent, type PointerEvent } from 'react'
import { Activity, Cable, Check, ChevronDown, CircleHelp, Command, Cpu, Eye, FolderOpen, Globe, Laptop, Layers3, Maximize2, Network, Plus, Radio, Router, Search, ServerCog, Settings2, ShieldCheck, Terminal, Trash2, X } from 'lucide-react'
import { ServerServices } from '@/components/server-services'

type DeviceKind = 'Router' | 'Switch' | 'PC' | 'Server' | 'WLC' | 'LAP'
type NetInterface = { name: string; ip: string; mask: string; enabled: boolean }
type DhcpPool = { id: number; name: string; network: string; mask: string; gateway: string; startIp: string }
const serverServiceNames = ['DHCP', 'DNS', 'HTTP', 'HTTPS', 'SYSLOG', 'SNMP', 'FTP', 'NTP', 'TFTP']
const serviceDescriptions: Record<string, string> = { DHCP: 'Address pools', DNS: 'Name resolution', 'HTTP/HTTPS': 'Web · ports 80 / 443', SYSLOG: 'Event collection · port 514', SNMP: 'Monitoring · port 161', FTP: 'File transfer · port 21', NTP: 'Time sync · port 123', TFTP: 'Trivial file transfer · port 69' }
type Device = { id: number; kind: DeviceKind; name: string; model: string; x: number; y: number; status: 'On' | 'Off'; hostname: string; gateway: string; interfaces: NetInterface[]; serverServices?: Record<string, boolean>; dhcpPools?: DhcpPool[]; serviceEntries?: Record<string, { id: number; [key: string]: string | number }[]> }
type Link = { id: number; a: number; b: number; cable: string; aInterface: string; bInterface: string }
type CliMode = 'user' | 'privileged' | 'config' | 'interface'

const deviceInfo: Record<DeviceKind, { model: string; color: string }> = {
  Router: { model: 'ISR 4321', color: 'router' },
  Switch: { model: 'Catalyst 2960', color: 'switch' },
  PC: { model: 'Generic PC', color: 'pc' },
  Server: { model: 'Server-PT', color: 'server' },
  WLC: { model: 'WLC 3504', color: 'wlc' },
  LAP: { model: 'Aironet 2802i', color: 'lap' },
}
function makeInterfaces(kind: DeviceKind): NetInterface[] {
  const names = kind === 'Router' ? ['GigabitEthernet0/0/0', 'GigabitEthernet0/0/1', 'GigabitEthernet0/1/0', 'Serial0/1/0', 'Console']
    : kind === 'Switch' ? ['FastEthernet0/1', 'FastEthernet0/2', 'GigabitEthernet0/1', 'GigabitEthernet0/2', 'VLAN1', 'Console']
      : kind === 'WLC' ? ['GigabitEthernet0/0', 'ServicePort', 'Console']
        : kind === 'LAP' ? ['GigabitEthernet0/0', 'Radio0', 'Radio1', 'Console']
          : kind === 'PC' || kind === 'Server' ? ['FastEthernet0', 'RS232'] : []
  return names.map((name) => ({ name, ip: '', mask: '', enabled: false }))
}

function shortInterfaceName(name: string) {
  return name.replace(/^GigabitEthernet/i, 'g').replace(/^FastEthernet/i, 'f').replace(/^Serial/i, 's').replace(/^VLAN/i, 'vlan')
}

const initialDevices: Device[] = [
  { id: 1, kind: 'Router', name: 'Router0', model: 'ISR 4321', x: 48, y: 31, status: 'On', hostname: 'Router0', gateway: '', interfaces: makeInterfaces('Router') },
  { id: 2, kind: 'Switch', name: 'Switch0', model: 'Catalyst 2960', x: 48, y: 66, status: 'On', hostname: 'Switch0', gateway: '', interfaces: makeInterfaces('Switch') },
  { id: 3, kind: 'PC', name: 'PC0', model: 'Generic PC', x: 19, y: 82, status: 'On', hostname: 'PC0', gateway: '', interfaces: makeInterfaces('PC') },
  { id: 4, kind: 'PC', name: 'PC1', model: 'Generic PC', x: 78, y: 82, status: 'On', hostname: 'PC1', gateway: '', interfaces: makeInterfaces('PC') },
]

function DeviceGlyph({ kind, size = 26 }: { kind: DeviceKind; size?: number }) {
  const props = { size, strokeWidth: 1.7 }
  if (kind === 'Router') return <Router {...props} />
  if (kind === 'Switch') return <Network {...props} />
  if (kind === 'Server') return <Cpu {...props} />
  if (kind === 'WLC') return <Router {...props} />
  if (kind === 'LAP') return <Radio {...props} />
  return <Laptop {...props} />
}

export default function Page() {
  const [devices, setDevices] = useState(initialDevices)
  const [links, setLinks] = useState<Link[]>([{ id: 1, a: 1, b: 2, cable: 'Copper straight-through', aInterface: 'GigabitEthernet0/0/0', bInterface: 'GigabitEthernet0/1' }, { id: 2, a: 2, b: 3, cable: 'Copper straight-through', aInterface: 'FastEthernet0/1', bInterface: 'FastEthernet0' }, { id: 3, a: 2, b: 4, cable: 'Copper straight-through', aInterface: 'FastEthernet0/2', bInterface: 'FastEthernet0' }])
  const [selectedId, setSelectedId] = useState<number | null>(1)
  const [tool, setTool] = useState<'select' | 'cable'>('select')
  const [cableStart, setCableStart] = useState<number | null>(null)
  const [consoleId, setConsoleId] = useState<number | null>(null)
  const [desktopId, setDesktopId] = useState<number | null>(null)
  const [desktopApp, setDesktopApp] = useState<string | null>(null)
  const [desktopInterface, setDesktopInterface] = useState('')
  const [desktopToolInput, setDesktopToolInput] = useState('')
  const [desktopToolResult, setDesktopToolResult] = useState('')
  const [dhcpDraft, setDhcpDraft] = useState({ name: '', network: '', mask: '255.255.255.0', gateway: '', startIp: '' })
  const [cableType, setCableType] = useState('Copper straight-through')
  const [showInterfaceIds, setShowInterfaceIds] = useState(false)
  const [pendingLink, setPendingLink] = useState<{ a: number; b: number } | null>(null)
  const [linkInterfaces, setLinkInterfaces] = useState({ a: '', b: '' })
  const [cliMode, setCliMode] = useState<CliMode>('user')
  const [currentInterface, setCurrentInterface] = useState('')
  const [search, setSearch] = useState('')
  const [command, setCommand] = useState('')
  const [commandLog, setCommandLog] = useState<string[]>(['Cisco IOS Software, Version 15.2', 'Copyright (c) 1986-2026 Cisco Systems', 'Type "help" for available sandbox commands.', '', 'Router0>'])
  const [sidebarTab, setSidebarTab] = useState<'Devices' | 'Connections'>('Devices')
  const [notice, setNotice] = useState('')
  const canvasRef = useRef<HTMLDivElement>(null)
  const dragOffset = useRef({ x: 0, y: 0 })
  const selected = devices.find((device) => device.id === selectedId) ?? null
  const activeConsole = devices.find((device) => device.id === consoleId) ?? null
  const activeDesktop = devices.find((device) => device.id === desktopId) ?? null
  const filteredKinds = (Object.keys(deviceInfo) as DeviceKind[]).filter((kind) => `${kind} ${deviceInfo[kind].model}`.toLowerCase().includes(search.toLowerCase()))
  const selectedLinks = useMemo(() => links.filter((link) => link.a === selectedId || link.b === selectedId), [links, selectedId])
  const hasRolloverConsole = (deviceId: number) => links.some((link) => {
    if (link.cable !== 'Console rollover') return false
    const workstationEnd = link.a === deviceId ? link.aInterface : link.b === deviceId ? link.bInterface : ''
    const remoteEnd = link.a === deviceId ? link.bInterface : link.b === deviceId ? link.aInterface : ''
    return workstationEnd === 'RS232' && remoteEnd === 'Console'
  })

  function addDevice(kind: DeviceKind) {
    const id = Date.now()
    const count = devices.filter((item) => item.kind === kind).length
    const name = `${kind === 'PC' ? 'PC' : kind}${count}`
    setDevices((current) => [...current, { id, kind, name, model: deviceInfo[kind].model, x: 25 + (current.length * 17) % 55, y: 25 + (current.length * 21) % 55, status: 'On', hostname: name, gateway: '', interfaces: makeInterfaces(kind), ...(kind === 'Server' ? { serverServices: Object.fromEntries(serverServiceNames.map((service) => [service, service === 'HTTP' || service === 'HTTPS'])), dhcpPools: [] } : {}) }])
    setSelectedId(id)
    setNotice(`${name} added to topology`)
    window.setTimeout(() => setNotice(''), 2200)
  }

  function removeDevice(id: number) {
    const name = devices.find((device) => device.id === id)?.name
    setDevices((current) => current.filter((device) => device.id !== id))
    setLinks((current) => current.filter((link) => link.a !== id && link.b !== id))
    setSelectedId(null)
    if (consoleId === id) setConsoleId(null)
    setNotice(`${name ?? 'Device'} removed`)
    window.setTimeout(() => setNotice(''), 2200)
  }

  function onPointerDown(event: PointerEvent<HTMLButtonElement>, id: number) {
    if (tool === 'cable') {
      if (cableStart === null) {
        setCableStart(id)
        setNotice('Select the second device to choose its cable interfaces')
        return
      }
      if (cableStart !== id && !links.some((link) => (link.a === cableStart && link.b === id) || (link.b === cableStart && link.a === id))) {
        const firstPort = availablePorts(cableStart)[0] ?? ''
        const secondPort = availablePorts(id)[0] ?? ''
        setPendingLink({ a: cableStart, b: id })
        setLinkInterfaces({ a: firstPort, b: secondPort })
        setCableStart(null)
      }
      return
    }
    setSelectedId(id)
    const bounds = canvasRef.current?.getBoundingClientRect()
    if (!bounds) return
    const node = devices.find((item) => item.id === id)
    if (!node) return
    dragOffset.current = { x: event.clientX - bounds.left - (node.x / 100) * bounds.width, y: event.clientY - bounds.top - (node.y / 100) * bounds.height }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function onPointerMove(event: PointerEvent<HTMLButtonElement>, id: number) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId) || tool === 'cable') return
    const bounds = canvasRef.current?.getBoundingClientRect()
    if (!bounds) return
    const x = Math.max(6, Math.min(94, ((event.clientX - bounds.left - dragOffset.current.x) / bounds.width) * 100))
    const y = Math.max(9, Math.min(91, ((event.clientY - bounds.top - dragOffset.current.y) / bounds.height) * 100))
    setDevices((current) => current.map((item) => item.id === id ? { ...item, x, y } : item))
  }

  function isConnected(sourceId: number, targetId: number) {
    if (sourceId === targetId) return true
    const visited = new Set<number>([sourceId])
    const queue = [sourceId]
    while (queue.length) {
      const current = queue.shift()!
      for (const link of links) {
        if (link.cable === 'Console rollover') continue
        const neighbor = link.a === current ? link.b : link.b === current ? link.a : null
        if (neighbor === null || visited.has(neighbor)) continue
        if (neighbor === targetId) return true
        visited.add(neighbor)
        queue.push(neighbor)
      }
    }
    return false
  }

  function lookupDns(name: string, clientId: number) {
    return devices
      .filter((device) => device.kind === 'Server' && device.serverServices?.DNS && isConnected(clientId, device.id))
      .flatMap((server) => server.serviceEntries?.DNS ?? [])
      .find((record) => String(record.name).toLowerCase() === name.toLowerCase() && String(record.type).toUpperCase() === 'A')
  }

  function runCommand(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!command.trim() || !activeConsole) return
    const input = command.trim()
    const parts = input.toLowerCase().split(/\s+/)
    const normalized = parts.join(' ')
    let response: string[] = []
    let nextMode = cliMode
    let nextInterface = currentInterface
    const currentPrompt = activeConsole.kind === 'PC' || activeConsole.kind === 'Server' ? `${activeConsole.hostname}>` : `${activeConsole.hostname}${cliMode === 'user' ? '>' : cliMode === 'interface' ? `(config-if-${currentInterface})#` : cliMode === 'config' ? '(config)#' : '#'}`
    const updateDevice = (update: (device: Device) => Device) => setDevices((current) => current.map((device) => device.id === activeConsole.id ? update(device) : device))

    if (input.toLowerCase() === 'clear') {
      setCommandLog([])
      setCommand('')
      return
    }
    if (activeConsole.kind === 'PC' || activeConsole.kind === 'Server') {
      const target = parts[1]?.replace(/^https?:\/\//, '').split('/')[0]
      const matched = devices.find((device) => device.hostname.toLowerCase() === target?.toLowerCase() || device.interfaces.some((item) => item.ip === target && item.enabled))
      const hostPrompt = `${activeConsole.hostname}>`
      const reachable = matched && matched.interfaces.some((item) => item.enabled && item.ip) && isConnected(activeConsole.id, matched.id)
      if (normalized === 'help' || input === '?') response = ['Commands: ipconfig /all, ping <IP|hostname>, tracert <IP|hostname>, nslookup <name>, arp -a, cls']
      else if (parts[0] === 'ipconfig') response = [...activeConsole.interfaces.map((item) => `${item.name}:\n   IPv4 Address . . . . . . . . . . : ${item.ip || '0.0.0.0'}\n   Subnet Mask  . . . . . . . . . . : ${item.mask || '0.0.0.0'}\n   Media State . . . . . . . . . . . : ${item.enabled ? 'Connected' : 'Disconnected'}`), `Default Gateway . . . . . . . . . : ${activeConsole.gateway || '0.0.0.0'}`]
      else if (parts[0] === 'ping' && target) response = reachable ? [`Pinging ${target} with 32 bytes of data:`, 'Reply from lab node: time<1ms', 'Reply from lab node: time<1ms', 'Reply from lab node: time<1ms', 'Reply from lab node: time<1ms', 'Packets: Sent = 4, Received = 4, Lost = 0 (0% loss)'] : [`Pinging ${target} with 32 bytes of data:`, 'Request timed out.', 'Packets: Sent = 4, Received = 0, Lost = 4 (100% loss)']
      else if (parts[0] === 'tracert' && target) response = reachable ? [`Tracing route to ${target} over the simulated topology:`, ...links.filter((link) => link.a === activeConsole.id || link.b === activeConsole.id).map((link, index) => `${index + 1}  ${devices.find((device) => device.id === (link.a === activeConsole.id ? link.b : link.a))?.hostname ?? 'lab hop'}  <1 ms`), 'Trace complete.'] : [`Unable to find a route to ${target} in this lab.`]
      else if (parts[0] === 'nslookup' && target) { const record = lookupDns(target, activeConsole.id); response = record ? [`Server:  reachable lab DNS`, `Name:    ${record.name}`, `Address: ${record.address}`] : [`*** lab DNS could not resolve ${target}`] }
      else if (normalized === 'arp -a') response = links.filter((link) => link.a === activeConsole.id || link.b === activeConsole.id).map((link) => { const neighbor = devices.find((device) => device.id === (link.a === activeConsole.id ? link.b : link.a)); return `${neighbor?.interfaces.find((item) => item.enabled && item.ip)?.ip || 'unassigned'}  ${neighbor?.hostname || 'neighbor'}  dynamic` })
      else if (normalized === 'cls') { setCommandLog([]); setCommand(''); return }
      else response = [`'${parts[0]}' is not recognized. Type help for supported commands.`]
      setCommandLog((current) => [...current, `${hostPrompt} ${input}`, ...response, hostPrompt])
      setCommand('')
      return
    }
    if (input === '?' || normalized === 'help') response = cliMode === 'user'
      ? ['Commands: enable, help, exit']
      : cliMode === 'privileged'
        ? ['Commands: configure terminal, show ip interface brief, show running-config, ping <ip>, exit']
        : cliMode === 'config'
          ? ['Commands: hostname <name>, interface <interface>, exit, end']
          : ['Commands: ip address <address> <mask>, no shutdown, shutdown, exit, end']
    else if (normalized === 'enable' && cliMode === 'user') nextMode = 'privileged'
    else if ((normalized === 'configure terminal' || normalized === 'conf t') && cliMode === 'privileged') {
      nextMode = 'config'
      response = ['Enter configuration commands. Use "end" to return to privileged EXEC mode.']
    } else if ((normalized === 'exit' || normalized === 'end') && cliMode !== 'user') {
      nextMode = normalized === 'end' ? 'privileged' : cliMode === 'interface' ? 'config' : cliMode === 'config' ? 'privileged' : 'user'
      nextInterface = ''
    } else if (parts[0] === 'hostname' && parts[1] && cliMode === 'config') {
      const hostname = input.slice(input.indexOf(' ') + 1).trim()
      updateDevice((device) => ({ ...device, hostname, name: hostname }))
    } else if ((parts[0] === 'interface' || parts[0] === 'int') && parts[1] && cliMode === 'config') {
      const requested = parts.slice(1).join('').toLowerCase()
      const aliases: Record<string, string> = { gigabitethernet: 'g', fastethernet: 'f', serial: 's' }
      const match = activeConsole.interfaces.find((item) => {
        const lowerName = item.name.toLowerCase()
        const shortName = lowerName.replace(/^gigabitethernet/, 'g').replace(/^fastethernet/, 'f').replace(/^serial/, 's')
        return lowerName === requested || shortName === requested || lowerName.startsWith(requested) || Object.entries(aliases).some(([full, short]) => requested.startsWith(short) && lowerName.startsWith(full) && shortName === requested)
      })
      if (!match) response = [`% Invalid interface. Available: ${activeConsole.interfaces.map((item) => item.name).join(', ')}`]
      else {
        nextMode = 'interface'
        nextInterface = match.name
      }
    } else if (normalized === 'show ip interface brief' && cliMode === 'privileged') {
      response = ['Interface              IP-Address       Status          Protocol', ...activeConsole.interfaces.map((item) => `${item.name.padEnd(22)} ${(item.ip || 'unassigned').padEnd(16)} ${item.enabled ? 'up' : 'administratively down'}    ${item.enabled ? 'up' : 'down'}`)]
    } else if (normalized === 'show running-config' && cliMode === 'privileged') {
      response = ['Building configuration...', `hostname ${activeConsole.hostname}`, '!', ...activeConsole.interfaces.flatMap((item) => [`interface ${item.name}`, ` ${item.ip ? `ip address ${item.ip} ${item.mask}` : 'no ip address'}`, ` ${item.enabled ? 'no shutdown' : 'shutdown'}`, '!'])]
    } else if (parts[0] === 'ip' && parts[1] === 'address' && parts.length === 4 && cliMode === 'interface') {
      const validIp = (value: string) => /^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$/.test(value)
      if (!validIp(parts[2]) || !validIp(parts[3])) response = ['% Enter a valid IPv4 address and subnet mask.']
      else updateDevice((device) => ({ ...device, interfaces: device.interfaces.map((item) => item.name === currentInterface ? { ...item, ip: parts[2], mask: parts[3] } : item) }))
    } else if ((normalized === 'no shutdown' || normalized === 'shutdown') && cliMode === 'interface') {
      const enabled = normalized === 'no shutdown'
      updateDevice((device) => ({ ...device, interfaces: device.interfaces.map((item) => item.name === currentInterface ? { ...item, enabled } : item) }))
      if (enabled) response = ['Interface enabled.']
    } else if (parts[0] === 'ping' && parts[1] && cliMode !== 'user') {
      const target = devices.find((device) => device.interfaces.some((item) => item.ip === parts[1] && item.enabled))
      response = target ? [`Sending 5 simulated ICMP echoes to ${parts[1]}...`, 'Reply: time<1ms', 'Reply: time<1ms', 'Reply: time<1ms', 'Reply: time<1ms', 'Reply: time<1ms', 'Success rate is 100 percent (5/5)'] : [`Sending 5 simulated ICMP echoes to ${parts[1]}...`, 'Request timed out.', 'Success rate is 0 percent (0/5)']
    } else if (normalized === 'show version' && cliMode !== 'user') response = ['NetLab IOS-compatible simulator', `${activeConsole.model} software, isolated local lab`]
    else response = [`% Invalid command or unavailable in ${cliMode} mode: ${input}`, 'Type ? for commands available in the current mode.']

    const nextPrompt = `${activeConsole.hostname}${nextMode === 'user' ? '>' : nextMode === 'interface' ? `(config-if-${nextInterface})#` : nextMode === 'config' ? '(config)#' : '#'}`
    setCliMode(nextMode)
    setCurrentInterface(nextInterface)
    setCommandLog((current) => [...current, `${currentPrompt} ${input}`, ...response, nextPrompt])
    setCommand('')
  }

  const positionOf = (id: number) => devices.find((item) => item.id === id)
  const availablePorts = (id: number) => {
    const device = devices.find((item) => item.id === id)
    if (!device) return []
    return device.interfaces.filter((port) => {
      const typeMatch = cableType === 'Serial DCE' ? port.name.startsWith('Serial') : cableType === 'Console rollover' ? port.name === 'Console' || port.name === 'RS232' : cableType === 'Fiber optic' ? port.name.startsWith('GigabitEthernet') : !port.name.startsWith('VLAN') && port.name !== 'Console' && port.name !== 'RS232' && !port.name.startsWith('Serial')
      const occupied = links.some((link) => (link.a === id && link.aInterface === port.name) || (link.b === id && link.bInterface === port.name))
      return typeMatch && !occupied
    }).map((port) => port.name)
  }
  function confirmCable() {
    if (!pendingLink || !linkInterfaces.a || !linkInterfaces.b) return
    setLinks((current) => [...current, { id: Date.now(), ...pendingLink, cable: cableType, aInterface: linkInterfaces.a, bInterface: linkInterfaces.b }])
    setPendingLink(null)
    setNotice(`Connected using ${cableType}`)
    window.setTimeout(() => setNotice(''), 2200)
  }
  function launchConsole(device: Device) {
    setDesktopId(null)
    setConsoleId(device.id)
    setCliMode('user')
    setCurrentInterface('')
    const greeting = device.kind === 'PC' || device.kind === 'Server' ? ['NetLab workstation command prompt', 'Commands are simulated against this lab only.', 'Type "help" for available commands.'] : ['Cisco IOS Software, Version 15.2', 'Copyright (c) 1986-2026 Cisco Systems', 'Type "?" for commands available in the current mode.']
    setCommandLog([...greeting, '', `${device.hostname}>`])
  }

  function launchRolloverConsole(workstation: Device) {
    const consoleLink = links.find((link) => link.cable === 'Console rollover' && ((link.a === workstation.id && link.aInterface === 'RS232') || (link.b === workstation.id && link.bInterface === 'RS232')))
    const targetId = consoleLink ? (consoleLink.a === workstation.id ? consoleLink.b : consoleLink.a) : null
    const target = devices.find((device) => device.id === targetId)
    if (!target || !consoleLink || ![consoleLink.aInterface, consoleLink.bInterface].some((name) => name === 'Console')) {
      setDesktopToolResult('Connect this workstation RS232 port to a device Console port with a Console rollover cable first.')
      return
    }
    launchConsole(target)
  }
  function runDesktopUtility(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!activeDesktop) return
    const query = desktopToolInput.trim()
    const protocol = query.toLowerCase().startsWith('https://') ? 'HTTPS' : 'HTTP'
    const target = query.replace(/^https?:\/\//i, '').split('/')[0]
    const dnsRecord = lookupDns(target, activeDesktop.id)
    const hostnameDevice = devices.find((device) => device.hostname.toLowerCase() === target.toLowerCase())
    const address = String(dnsRecord?.address ?? hostnameDevice?.interfaces.find((item) => item.enabled && item.ip)?.ip ?? target)
    const match = hostnameDevice ?? devices.find((device) => device.interfaces.some((item) => item.ip === address && item.enabled))
    const reachable = match && match.interfaces.some((item) => item.enabled && item.ip) && isConnected(activeDesktop.id, match.id)
    if (desktopApp === 'Ping') setDesktopToolResult(reachable ? `Reply from ${address}: time<1ms. This device is reachable in the lab simulation.` : `No reply from ${target || 'empty target'}. Check the address and topology links.`)
    else if (desktopApp === 'Traceroute') setDesktopToolResult(reachable ? `Route found: ${activeDesktop.hostname} → ${match.hostname}. Hops shown are limited to connected lab devices.` : `No route to ${target || 'empty target'} in the current lab.`)
    else if (desktopApp === 'DNS Lookup') setDesktopToolResult(dnsRecord ? `${dnsRecord.name} resolves to ${dnsRecord.address}` : `No active lab DNS record found for ${target || 'empty name'}.`)
    else if (desktopApp === 'Web Browser') {
      const webServer = devices.find((device) => device.kind === 'Server' && isConnected(activeDesktop.id, device.id) && device.interfaces.some((item) => item.enabled && item.ip === address))
      const pageName = query.replace(/^https?:\/\//i, '').split('/').slice(1).join('/') || 'index.html'
      const page = webServer?.serviceEntries?.['HTTP/HTTPS']?.find((entry) => String(entry.name) === pageName)
      const serviceIsOn = Boolean(webServer?.serverServices?.[protocol])
      setDesktopToolResult(!webServer ? `No reachable lab web server found for ${target || 'empty address'}.` : !serviceIsOn ? `${protocol} is turned off on ${webServer.hostname}.` : page ? `${protocol} ${target}/${pageName} · ${webServer.hostname}\n${String(page.content ?? '')}` : `${protocol} is running on ${webServer.hostname}, but ${pageName} was not found.`)
    }
    else if (desktopApp === 'Traffic Generator') setDesktopToolResult('Simulation queued: 10 packets, limited to connected devices in this topology.')
    else setDesktopToolResult(`${desktopApp} is ready for this isolated device simulation.`)
  }
  const selectedNetInterface = activeDesktop?.interfaces.find((item) => item.name === desktopInterface) ?? activeDesktop?.interfaces[0]
  const desktopApps = [
    { name: 'IP Configuration', icon: <Network size={25} />, tone: 'orange' },
    { name: 'Command Prompt', icon: <Terminal size={25} />, tone: 'slate' },
    { name: 'Web Browser', icon: <Globe size={25} />, tone: 'coral' },
    { name: 'Ping', icon: <Activity size={25} />, tone: 'red' },
    { name: 'Traceroute', icon: <Network size={25} />, tone: 'violet' },
    { name: 'DNS Lookup', icon: <Search size={25} />, tone: 'orange' },
    { name: 'Terminal', icon: <Cable size={25} />, tone: 'blue' },
    ...(activeDesktop?.kind === 'Server' ? [{ name: 'Services', icon: <ServerCog size={25} />, tone: 'mint' }] : []),
  ]
  const visibleDesktopApps = activeDesktop && (activeDesktop.kind === 'Router' || activeDesktop.kind === 'Switch' || activeDesktop.kind === 'WLC' || activeDesktop.kind === 'LAP')
    ? desktopApps.filter((app) => app.name === 'IP Configuration' || app.name === 'Command Prompt')
    : desktopApps.filter((app) => app.name !== 'Command Prompt' && (app.name !== 'Terminal' || Boolean(activeDesktop && hasRolloverConsole(activeDesktop.id))))

  return (
    <main className="lab-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="NetLab home"><span className="brand-mark"><Network size={19} /></span><span>NET<span className="brand-accent">LAB</span></span><span className="brand-divider" /><small>PACKET TRACER</small></a>
        <nav className="main-nav" aria-label="Main navigation"><a className="nav-active" href="#lab">Workspace</a><a href="#devices">Devices</a><a href="#console">Console</a></nav>
        <div className="top-actions"><span className="online-pill"><span /> SIMULATION READY</span><button className="icon-button" aria-label="Help"><CircleHelp size={17} /></button><button className="avatar" aria-label="User account">N</button></div>
      </header>

      <section className="workspace-heading" id="lab">
        <div><div className="eyebrow"><span className="eyebrow-line" /> NETWORK ENGINEERING WORKSPACE</div><h1>Network sandbox</h1><p className="subheading">Build a topology. Connect devices. Configure from the console.</p></div>
        <div className="heading-actions"><label className="lab-name-label">LAB NAME<input aria-label="Lab name" defaultValue="My network lab" /></label><button className="secondary-button" onClick={() => { setDevices(initialDevices); setLinks([{ id: 1, a: 1, b: 2, cable: 'Copper straight-through', aInterface: 'GigabitEthernet0/0/0', bInterface: 'GigabitEthernet0/1' }, { id: 2, a: 2, b: 3, cable: 'Copper straight-through', aInterface: 'FastEthernet0/1', bInterface: 'FastEthernet0' }, { id: 3, a: 2, b: 4, cable: 'Copper straight-through', aInterface: 'FastEthernet0/2', bInterface: 'FastEthernet0' }]); setSelectedId(1); setNotice('Example topology restored'); window.setTimeout(() => setNotice(''), 2200) }}><FolderOpen size={15} /> Reset lab</button><button className="primary-button" onClick={() => { setNotice('Lab saved in this session'); window.setTimeout(() => setNotice(''), 2200) }}><Check size={15} /> Save lab</button></div>
      </section>

      <section className="toolbar" aria-label="Topology tools">
        <div className="tool-group"><button className={`tool-button ${tool === 'select' ? 'tool-active' : ''}`} onClick={() => { setTool('select'); setCableStart(null) }}><Eye size={15} /> Select</button><button className={`tool-button ${tool === 'cable' ? 'tool-active' : ''}`} onClick={() => { setTool(tool === 'cable' ? 'select' : 'cable'); setCableStart(null) }}><Cable size={16} /> Cable</button></div>
        <div className="toolbar-separator" /><span className="toolbar-hint">{tool === 'cable' ? 'Choose two devices to connect' : 'Drag devices to arrange your topology'}</span><div className="toolbar-right"><span className="device-count"><Network size={15} /> {devices.length} devices</span><button className={`fit-button ${showInterfaceIds ? 'tool-active' : ''}`} aria-pressed={showInterfaceIds} onClick={() => setShowInterfaceIds((visible) => !visible)}><Eye size={14} /> Interface IDs</button><button className="fit-button" onClick={() => { setDevices((current) => current.map((d, i) => ({ ...d, x: [48, 48, 19, 78][i % 4], y: [31, 66, 82, 82][i % 4] }))) }}><Maximize2 size={15} /> Fit view</button></div>
      </section>

      <section className="lab-body">
        <aside className="device-panel" id="devices">
          <div className="panel-heading"><span><Layers3 size={16} /> Device library</span><span className="available-badge">6 TYPES</span></div>
          <div className="panel-tabs"><button className={sidebarTab === 'Devices' ? 'panel-tab active' : 'panel-tab'} onClick={() => setSidebarTab('Devices')}><Cpu size={14} /> Devices</button><button className={sidebarTab === 'Connections' ? 'panel-tab active' : 'panel-tab'} onClick={() => setSidebarTab('Connections')}><Cable size={14} /> Connections</button></div>
          {sidebarTab === 'Devices' ? <><div className="search-box"><Search size={15} /><input aria-label="Search device library" placeholder="Search devices..." value={search} onChange={(event) => setSearch(event.target.value)} /></div><div className="vendor-filter"><span>DEVICE TYPE</span><button>All devices <ChevronDown size={14} /></button></div><div className="device-list">{filteredKinds.map((kind) => <button className="device-card" key={kind} onClick={() => addDevice(kind)}><span className={`device-icon ${deviceInfo[kind].color}`}><DeviceGlyph kind={kind} /></span><span className="device-card-copy"><strong>{kind}</strong><small>{deviceInfo[kind].model}</small></span><span className="add-device"><Plus size={17} /></span></button>)}{filteredKinds.length === 0 && <p className="empty-search">No matching device types</p>}</div><div className="panel-footnote"><span className="footnote-icon"><Command size={14} /></span><span>Click a device to add it to your topology.</span></div></> : <div className="connection-library"><p>Pick a cable, choose Cable on the toolbar, then select two devices and their ports.</p><label className="cable-select-label">CABLE TYPE<select value={cableType} onChange={(event) => setCableType(event.target.value)}><option>Copper straight-through</option><option>Copper crossover</option><option>Fiber optic</option><option>Serial DCE</option><option>Console rollover</option></select></label><div className="connection-option"><span className="cable-swatch" /> Copper straight-through <small>RJ-45</small></div><div className="connection-option"><span className="cable-swatch crossover" /> Copper crossover <small>RJ-45</small></div><div className="connection-option"><span className="cable-swatch fiber" /> Fiber optic <small>LC</small></div><div className="connection-option"><span className="cable-swatch serial" /> Serial DCE / DTE <small>Serial</small></div><div className="connection-option"><span className="cable-swatch console" /> Console rollover <small>Console</small></div></div>}
        </aside>

        <section className="topology-panel" aria-label="Network topology canvas">
          <div className="canvas-toolbar"><span><span className="live-dot" /> TOPOLOGY CANVAS</span><span className="canvas-helper">{tool === 'cable' ? 'Select a source, then a destination' : 'Select a device to inspect · Double-click to open device desktop'}</span></div>
          <div className={`topology-canvas ${tool === 'cable' ? 'cable-mode' : ''}`} ref={canvasRef}>
            <div className="canvas-grid" />
            <svg className="cable-layer" aria-label="Device connections">{links.map((link) => { const a = positionOf(link.a); const b = positionOf(link.b); if (!a || !b || !canvasRef.current) return null; return <g key={link.id}><line x1={`${a.x}%`} y1={`${a.y}%`} x2={`${b.x}%`} y2={`${b.y}%`} className={`cable-line ${link.cable.toLowerCase().includes('crossover') ? 'cable-crossover' : link.cable.toLowerCase().includes('fiber') ? 'cable-fiber' : link.cable.toLowerCase().includes('serial') ? 'cable-serial' : link.cable.toLowerCase().includes('console') ? 'cable-console' : ''}`} /><circle cx={`${(a.x + b.x) / 2}%`} cy={`${(a.y + b.y) / 2}%`} r="3.5" className="cable-joint" />{showInterfaceIds && <><text x={`${a.x + (b.x - a.x) * 0.2}%`} y={`${a.y + (b.y - a.y) * 0.2 - 2}%`} className="interface-id-label">({shortInterfaceName(link.aInterface)})</text><text x={`${b.x + (a.x - b.x) * 0.2}%`} y={`${b.y + (a.y - b.y) * 0.2 + 2}%`} className="interface-id-label">({shortInterfaceName(link.bInterface)})</text></>}</g> })}</svg>
            {devices.map((device) => <button key={device.id} className={`topology-node ${selectedId === device.id ? 'node-selected' : ''} ${cableStart === device.id ? 'node-cable-start' : ''}`} style={{ left: `${device.x}%`, top: `${device.y}%` }} onPointerDown={(event) => onPointerDown(event, device.id)} onPointerMove={(event) => onPointerMove(event, device.id)} onDoubleClick={() => { if (tool !== 'cable') { setDesktopId(device.id); setDesktopApp(null); setDesktopToolResult('') } }} aria-label={`${device.kind} ${device.name}${tool === 'cable' ? ', select to cable' : ', double-click to open desktop GUI'}`}><span className={`node-glyph ${deviceInfo[device.kind].color}`}><DeviceGlyph kind={device.kind} size={27} /></span><span className="node-label">{device.name}</span><span className="node-model">{device.model}</span><span className={`node-state ${device.status === 'On' ? 'state-on' : 'state-off'}`} /></button>)}
            {devices.length === 0 && <div className="empty-canvas"><Network size={36} /><strong>Your topology starts here</strong><span>Add a device from the library to begin building your lab.</span></div>}
            <div className="canvas-legend"><span><i className="legend-device" /> Device</span><span><i className="legend-cable" /> Ethernet cable</span></div>
            <div className="zoom-control"><button aria-label="Zoom out" onClick={() => setNotice('Canvas zoom adjusted')}>−</button><span>100%</span><button aria-label="Zoom in" onClick={() => setNotice('Canvas zoom adjusted')}>+</button></div>
          </div>
        </section>

        <aside className="inspector-panel"><div className="panel-heading"><span><Settings2 size={16} /> Inspector</span>{selected && <span className="selected-badge">SELECTED</span>}</div>{selected ? <div className="inspector-content"><div className="inspector-device"><span className={`inspector-glyph ${deviceInfo[selected.kind].color}`}><DeviceGlyph kind={selected.kind} size={27} /></span><div><h2>{selected.name}</h2><p>{selected.kind} · {selected.model}</p></div></div><div className="status-row"><span>Power state</span><span className="status-value"><i className={`status-indicator ${selected.status === 'On' ? 'state-on' : 'state-off'}`} />{selected.status}</span></div><div className="inspector-section"><div className="section-title">DEVICE SETTINGS</div><label>Hostname<input value={selected.hostname} onChange={(event) => setDevices((current) => current.map((item) => item.id === selected.id ? { ...item, hostname: event.target.value, name: event.target.value } : item))} /></label><label>Model<input value={selected.model} readOnly /></label></div><div className="inspector-section"><div className="section-title">CONNECTIONS <span>{selectedLinks.length}</span></div>{selectedLinks.length ? selectedLinks.map((link) => { const other = positionOf(link.a === selected.id ? link.b : link.a); return <div key={link.id} className="link-row"><span className="link-dot" /><span>{other?.name ?? 'Device'} · {link.a === selected.id ? link.aInterface : link.bInterface}</span><span className="link-type">{link.cable.replace('Copper ', '')}</span><button aria-label={`Remove cable to ${other?.name}`} onClick={() => setLinks((current) => current.filter((item) => item.id !== link.id))}><X size={14} /></button></div> }) : <p className="no-links">No cables connected yet.</p>}</div><div className="inspector-actions"><button className="console-button" aria-label={`Open ${selected.name} desktop GUI`} onClick={() => { setDesktopId(selected.id); setDesktopApp(null); setDesktopToolResult('') }}><Laptop size={15} /> Open desktop GUI</button><button className="console-button" onClick={() => launchConsole(selected)}><Terminal size={15} /> Open console</button><button className="delete-button" onClick={() => removeDevice(selected.id)}><Trash2 size={15} /> Delete device</button></div></div> : <div className="inspector-empty"><Settings2 size={23} /><strong>No device selected</strong><span>Select a device on the canvas to view its settings and connections.</span></div>}</aside>
      </section>

      {notice && <div className="toast" role="status"><Check size={15} /> {notice}</div>}

      {activeDesktop && <div className="modal-backdrop desktop-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setDesktopId(null) }}><section className="desktop-window" role="dialog" aria-modal="true" aria-label={`${activeDesktop.name} device desktop`}><header className="desktop-titlebar"><div className="desktop-device-title"><span className="desktop-device-mark"><DeviceGlyph kind={activeDesktop.kind} size={17} /></span><strong>{activeDesktop.name}</strong><span className="desktop-title-divider" /><span>{activeDesktop.kind.toUpperCase()} · {activeDesktop.model}</span></div><div className="desktop-device-meta"><span>MAC 00:50:92:09:55:01</span><button aria-label="Close device desktop" className="icon-button" onClick={() => setDesktopId(null)}><X size={18} /></button></div></header>{desktopApp ? <div className="desktop-app-screen"><div className="desktop-app-toolbar"><button className="desktop-back" onClick={() => { setDesktopApp(null); setDesktopToolResult('') }}>← All applications</button><span>{desktopApp}</span></div>{desktopApp === 'IP Configuration' ? <section className="desktop-app-card"><div className="desktop-app-heading"><Network size={22} /><div><h2>IP Configuration</h2><p>Configure this device&apos;s simulated network interface.</p></div></div><label>Interface<select value={selectedNetInterface?.name ?? ''} onChange={(event) => setDesktopInterface(event.target.value)}>{activeDesktop.interfaces.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}</select></label>{selectedNetInterface && <><label>IPv4 address<input aria-label="IPv4 address" placeholder="192.168.1.10" value={selectedNetInterface.ip} onChange={(event) => setDevices((current) => current.map((device) => device.id === activeDesktop.id ? { ...device, interfaces: device.interfaces.map((item) => item.name === selectedNetInterface.name ? { ...item, ip: event.target.value } : item) } : device))} /></label><label>Subnet mask<input aria-label="Subnet mask" placeholder="255.255.255.0" value={selectedNetInterface.mask} onChange={(event) => setDevices((current) => current.map((device) => device.id === activeDesktop.id ? { ...device, interfaces: device.interfaces.map((item) => item.name === selectedNetInterface.name ? { ...item, mask: event.target.value } : item) } : device))} /></label>{(activeDesktop.kind === 'PC' || activeDesktop.kind === 'Server') && <label>Default gateway<input aria-label="Default gateway" placeholder="192.168.1.1" value={activeDesktop.gateway} onChange={(event) => setDevices((current) => current.map((device) => device.id === activeDesktop.id ? { ...device, gateway: event.target.value } : device))} /></label>}<div className="desktop-interface-footer"><span className={selectedNetInterface.enabled ? 'interface-enabled' : ''}>{selectedNetInterface.enabled ? 'Interface enabled' : 'Interface disabled'}</span><button className="desktop-apply-button" onClick={() => setDevices((current) => current.map((device) => device.id === activeDesktop.id ? { ...device, interfaces: device.interfaces.map((item) => item.name === selectedNetInterface.name ? { ...item, enabled: !item.enabled } : item) } : device))}>{selectedNetInterface.enabled ? 'Disable interface' : 'Enable interface'}</button></div></>}</section> : ['Ping', 'Traceroute', 'DNS Lookup', 'Web Browser', 'Traffic Generator', 'Telnet / SSH Client'].includes(desktopApp) ? <section className="desktop-app-card"><div className="desktop-app-heading"><Globe size={22} /><div><h2>{desktopApp}</h2><p>Runs against devices and services in this lab only.</p></div></div><form className="desktop-utility-form" onSubmit={runDesktopUtility}><label>{desktopApp === 'DNS Lookup' ? 'Hostname or IPv4 address' : desktopApp === 'Web Browser' ? 'Lab URL' : 'Target hostname or IPv4 address'}<input value={desktopToolInput} onChange={(event) => setDesktopToolInput(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault() }} placeholder={desktopApp === 'Web Browser' ? 'http://server1.lab' : '192.168.1.10 or PC0'} /></label><button className="desktop-apply-button" type="submit">Run {desktopApp}</button></form>{desktopToolResult && <p className="desktop-tool-result" role="status">{desktopToolResult}</p>}</section> : desktopApp === 'Services' ? <ServerServices serverServices={activeDesktop.serverServices} dhcpPools={activeDesktop.dhcpPools} serviceEntries={activeDesktop.serviceEntries} onChange={(changes) => setDevices((current) => current.map((device) => device.id === activeDesktop.id ? { ...device, ...changes } : device))} /> : desktopApp === 'ServicesLegacy' ? <section className="desktop-app-card server-services-card"><div className="desktop-app-heading"><ServerCog size={22} /><div><h2>Server services</h2><p>Configure services simulated within this network lab.</p></div></div><div className="service-list">{serverServiceNames.map((service) => { const enabled = Boolean(activeDesktop.serverServices?.[service]); return <div className="service-row" key={service}><div><strong>{service}</strong><small>{serviceDescriptions[service]}</small></div><button className={`service-toggle ${enabled ? 'service-enabled' : ''}`} type="button" role="switch" aria-checked={enabled} aria-label={`${service} service`} onClick={() => setDevices((current) => current.map((device) => device.id === activeDesktop.id ? { ...device, serverServices: { ...Object.fromEntries(serverServiceNames.map((name) => [name, false])), ...device.serverServices, [service]: !enabled } } : device))}><span /></button></div> })}</div><div className="dhcp-pools-section"><div className="dhcp-pools-heading"><div><h3>DHCP pools</h3><p>Define address ranges for DHCP clients.</p></div><span>{activeDesktop.dhcpPools?.length ?? 0} POOLS</span></div><form className="dhcp-pool-form" onSubmit={(event) => { event.preventDefault(); const pool = { id: Date.now(), ...dhcpDraft, name: dhcpDraft.name.trim() }; setDevices((current) => current.map((device) => device.id === activeDesktop.id ? { ...device, dhcpPools: [...(device.dhcpPools ?? []), pool] } : device)); setDhcpDraft({ name: '', network: '', mask: '255.255.255.0', gateway: '', startIp: '' }); setDevices((current) => current.map((device) => device.id === activeDesktop.id ? { ...device, serverServices: { ...device.serverServices, DHCP: true } } : device)) }}><label>Pool name<input required aria-label="DHCP pool name" placeholder="Office-LAN" value={dhcpDraft.name} onChange={(event) => setDhcpDraft((draft) => ({ ...draft, name: event.target.value }))} /></label><div className="dhcp-pool-fields"><label>Network<input required aria-label="DHCP network" placeholder="192.168.1.0" value={dhcpDraft.network} onChange={(event) => setDhcpDraft((draft) => ({ ...draft, network: event.target.value }))} /></label><label>Subnet mask<input required aria-label="DHCP subnet mask" placeholder="255.255.255.0" value={dhcpDraft.mask} onChange={(event) => setDhcpDraft((draft) => ({ ...draft, mask: event.target.value }))} /></label><label>Default gateway<input aria-label="DHCP default gateway" placeholder="192.168.1.1" value={dhcpDraft.gateway} onChange={(event) => setDhcpDraft((draft) => ({ ...draft, gateway: event.target.value }))} /></label><label>Starting address<input required aria-label="DHCP starting address" placeholder="192.168.1.100" value={dhcpDraft.startIp} onChange={(event) => setDhcpDraft((draft) => ({ ...draft, startIp: event.target.value }))} /></label></div><button className="desktop-apply-button" type="submit">Add DHCP pool</button></form>{activeDesktop.dhcpPools?.map((pool) => <div className="dhcp-pool-item" key={pool.id}><span><strong>{pool.name}</strong><small>{pool.network} / {pool.mask} · starts {pool.startIp}{pool.gateway ? ` · gateway ${pool.gateway}` : ''}</small></span><button type="button" aria-label={`Remove DHCP pool ${pool.name}`} onClick={() => setDevices((current) => current.map((device) => device.id === activeDesktop.id ? { ...device, dhcpPools: (device.dhcpPools ?? []).filter((item) => item.id !== pool.id) } : device))}><Trash2 size={15} /></button></div>)}</div></section> : <section className="desktop-app-card"><div className="desktop-app-heading"><ServerCog size={22} /><div><h2>{desktopApp}</h2><p>Available in this isolated network lab.</p></div></div><p className="desktop-app-description">{desktopApp === 'Email' ? 'Configure a local mail client for simulated mail services.' : desktopApp === 'MIB Browser' ? 'Inspect simulated SNMP information for connected devices.' : desktopApp === 'Multicast' ? 'Review multicast groups within the current topology.' : 'Collect and review simulated network events from connected devices.'}</p></section>}</div> : <div className="desktop-launcher"><div className="desktop-welcome"><span className="desktop-welcome-kicker">DEVICE DESKTOP</span><h2>{activeDesktop.name}</h2><p>Choose a tool to configure or inspect this device.</p></div><div className="desktop-app-grid">{visibleDesktopApps.map((app) => <button key={app.name} className="desktop-app-launcher" onClick={() => { if (app.name === 'Command Prompt') launchConsole(activeDesktop); else if (app.name === 'Terminal') launchRolloverConsole(activeDesktop); else { setDesktopApp(app.name); setDesktopToolResult(''); setDesktopToolInput(''); if (app.name === 'IP Configuration') setDesktopInterface(activeDesktop.interfaces[0]?.name ?? '') } }}><span className={`desktop-app-icon ${app.tone}`}>{app.icon}</span><span>{app.name}</span></button>)}</div><div className="desktop-footer-note"><ShieldCheck size={14} /> Local simulation · no external network access</div></div>}</section></div>}

      {pendingLink && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setPendingLink(null) }}><section className="cable-dialog" role="dialog" aria-modal="true" aria-labelledby="cable-dialog-title"><header className="cable-dialog-header"><div><span className="dialog-kicker">PHYSICAL CONNECTION</span><h2 id="cable-dialog-title">Choose device interfaces</h2></div><button aria-label="Close interface picker" className="icon-button" onClick={() => setPendingLink(null)}><X size={18} /></button></header><p className="cable-dialog-copy">Select a compatible free interface at each end of the {cableType.toLowerCase()}.</p><label>{positionOf(pendingLink.a)?.name ?? 'Device A'} interface<select value={linkInterfaces.a} onChange={(event) => setLinkInterfaces((current) => ({ ...current, a: event.target.value }))}><option value="">Select an available port</option>{availablePorts(pendingLink.a).map((port) => <option key={port}>{port}</option>)}</select></label><label>{positionOf(pendingLink.b)?.name ?? 'Device B'} interface<select value={linkInterfaces.b} onChange={(event) => setLinkInterfaces((current) => ({ ...current, b: event.target.value }))}><option value="">Select an available port</option>{availablePorts(pendingLink.b).map((port) => <option key={port}>{port}</option>)}</select></label>{(!availablePorts(pendingLink.a).length || !availablePorts(pendingLink.b).length) && <p className="cable-dialog-warning">One device has no free compatible interface. Cancel and choose another cable type or device.</p>}<div className="cable-dialog-actions"><button className="secondary-button" onClick={() => setPendingLink(null)}>Cancel</button><button className="primary-button" disabled={!linkInterfaces.a || !linkInterfaces.b} onClick={confirmCable}><Cable size={15} /> Connect devices</button></div></section></div>}

      {activeConsole && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setConsoleId(null) }}><section className="console-window" id="console" role="dialog" aria-modal="true" aria-label={`${activeConsole.name} console`}><div className="console-header"><div className="console-title"><span className="console-led" /><span>{activeConsole.name}</span><span className="console-subtitle">{activeConsole.kind === 'PC' || activeConsole.kind === 'Server' ? 'COMMAND PROMPT' : 'IOS CLI'}</span></div><button aria-label="Close console" className="icon-button" onClick={() => setConsoleId(null)}><X size={18} /></button></div><div className="console-status"><span><span className="live-dot" /> SESSION ACTIVE</span><span>{activeConsole.model}</span><span>LOCAL SIMULATION</span></div><div className="terminal-output" aria-live="polite">{commandLog.map((line, index) => <div key={`${index}-${line}`} className={line.startsWith('%') ? 'terminal-error' : ''}>{line || '\u00a0'}</div>)}</div><form className="terminal-form" onSubmit={runCommand}><span className="terminal-prompt">{activeConsole.kind === 'PC' || activeConsole.kind === 'Server' ? `${activeConsole.hostname}>` : `${activeConsole.hostname}${cliMode === 'user' ? '>' : cliMode === 'interface' ? `(config-if-${currentInterface})#` : cliMode === 'config' ? '(config)#' : '#'}`}</span><input autoFocus aria-label="Enter a Cisco IOS sandbox command" placeholder="Type a command..." value={command} onChange={(event) => setCommand(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && (event.nativeEvent.isComposing || event.keyCode === 229)) event.preventDefault() }} /><button type="submit" aria-label="Run command"><span>RUN</span><Plus size={14} /></button></form><div className="terminal-footer"><span><ShieldCheck size={13} /> Isolated sandbox · no external network access</span><span>Enter ↵ to run</span></div></section></div>}

      <footer className="status-bar"><span><Activity size={13} /> All systems operational</span><span>NETLAB SANDBOX <b>·</b> SESSION LOCAL</span><span><span className="live-dot" /> Ready</span></footer>
    </main>
  )
}
