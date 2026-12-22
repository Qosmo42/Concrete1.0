import asyncio, tools

async def main():
    r1 = await tools.call_tool(None, 'report_finding', {
        'target': '192.168.56.102', 'name': 'Reflected XSS',
        'location': 'http://192.168.56.102/search?q=', 'severity': 'high',
        'poc': 'q=<script>alert(1)</script> -> script tereksekusi',
        'impact': 'Pencurian sesi korban', 'recommendation': 'Encode output, pasang CSP'})
    print('finding 1:', r1)
    r2 = await tools.call_tool(None, 'report_finding', {
        'target': '192.168.56.102', 'name': 'Directory listing',
        'location': 'http://192.168.56.102/backup/', 'severity': 'medium',
        'poc': 'Akses /backup/ menampilkan daftar file',
        'impact': 'Kebocoran file sensitif', 'recommendation': 'Matikan autoindex'})
    print('finding 2:', r2)
    print('summary :', await tools.call_tool(None, 'report_summary', {'target': '192.168.56.102'}))

asyncio.run(main())
