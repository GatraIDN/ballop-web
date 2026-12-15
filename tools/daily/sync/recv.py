import http.server,sys,time
out=sys.argv[1]
class H(http.server.BaseHTTPRequestHandler):
    def do_POST(s):
        n=int(s.headers['Content-Length']);d=s.rfile.read(n)
        name=s.path.strip('/') or 'data'
        open(f"{out}/{name}.json",'wb').write(d)
        s.send_response(200);s.send_header('Access-Control-Allow-Origin','*');s.end_headers();s.wfile.write(b'ok')
    def do_GET(s):
        d=open(out+'/'+s.path.strip('/'),'rb').read()
        s.send_response(200);s.send_header('Access-Control-Allow-Origin','*');s.send_header('Access-Control-Allow-Private-Network','true');s.send_header('Content-Type','text/plain');s.end_headers();s.wfile.write(d)
    def do_OPTIONS(s):
        s.send_response(200);s.send_header('Access-Control-Allow-Origin','*');s.send_header('Access-Control-Allow-Headers','*');s.send_header('Access-Control-Allow-Private-Network','true');s.end_headers()
http.server.HTTPServer(('127.0.0.1',8765),H).serve_forever()
