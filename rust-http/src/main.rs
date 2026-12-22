mod scan;

use std::io::{self, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::{
    Arc,
    atomic::{AtomicUsize, Ordering},
};
use std::time::Duration;

const MAX_HEADER: usize = 32 * 1024;
const MAX_BODY: usize = 16 * 1024;
const MAX_CONNECTIONS: usize = 64;
const TIMEOUT: Duration = Duration::from_secs(15);

#[derive(Debug, PartialEq, Eq)]
enum Error {
    BadRequest,
    TooLarge,
    Forbidden,
    Method,
    Unsupported,
    Upstream,
}

struct Request<'a> {
    method: &'a str,
    target: &'a str,
    headers: Vec<(&'a str, &'a str)>,
    length: usize,
}

fn valid_name(name: &str) -> bool {
    !name.is_empty()
        && name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"!#$%&'*+-.^_|~".contains(&b))
}

fn parse_header<'a>(header: &'a [u8], gateway_port: u16) -> Result<Request<'a>, Error> {
    let text = std::str::from_utf8(header).map_err(|_| Error::BadRequest)?;
    let text = text.strip_suffix("\r\n\r\n").ok_or(Error::BadRequest)?;
    let mut lines = text.split("\r\n");
    let mut first = lines.next().ok_or(Error::BadRequest)?.split(' ');
    let method = first.next().ok_or(Error::BadRequest)?;
    let target = first.next().ok_or(Error::BadRequest)?;
    if first.next() != Some("HTTP/1.1") || first.next().is_some() {
        return Err(Error::BadRequest);
    }
    if !matches!(
        method,
        "GET" | "HEAD" | "POST" | "PUT" | "DELETE" | "OPTIONS"
    ) {
        return Err(Error::Method);
    }
    if !target.starts_with('/')
        || target.starts_with("//")
        || target
            .bytes()
            .any(|b| !b.is_ascii_graphic() || b == b'#' || b == b'\\')
    {
        return Err(Error::BadRequest);
    }
    let mut headers = Vec::new();
    let mut host = None;
    let mut origin = None;
    let mut length = None;
    for line in lines {
        let (name, value) = line.split_once(':').ok_or(Error::BadRequest)?;
        let value = value.trim_matches([' ', '\t']);
        if !valid_name(name) || !scan::valid_header_value(value.as_bytes()) {
            return Err(Error::BadRequest);
        }
        if name.eq_ignore_ascii_case("host") {
            if host.replace(value).is_some() {
                return Err(Error::BadRequest);
            }
        } else if name.eq_ignore_ascii_case("origin") {
            if origin.replace(value).is_some() {
                return Err(Error::BadRequest);
            }
        } else if name.eq_ignore_ascii_case("content-length") {
            if length.is_some() {
                return Err(Error::BadRequest);
            }
            length = Some(scan::bounded_decimal(value.as_bytes(), MAX_BODY).map_err(
                |err| match err {
                    scan::DecimalError::Invalid => Error::BadRequest,
                    scan::DecimalError::TooLarge => Error::TooLarge,
                },
            )?);
        } else if [
            "transfer-encoding",
            "expect",
            "upgrade",
            "trailer",
            "te",
            "proxy-connection",
        ]
        .iter()
        .any(|h| name.eq_ignore_ascii_case(h))
        {
            return Err(Error::Unsupported);
        } else if name.eq_ignore_ascii_case("connection") {
            if !value.split(',').all(|v| {
                v.trim().eq_ignore_ascii_case("close")
                    || v.trim().eq_ignore_ascii_case("keep-alive")
            }) {
                return Err(Error::Unsupported);
            }
        } else {
            headers.push((name, value));
        }
    }
    let host = host.ok_or(Error::BadRequest)?;
    if host != format!("127.0.0.1:{gateway_port}")
        && !host.eq_ignore_ascii_case(&format!("localhost:{gateway_port}"))
    {
        return Err(Error::Forbidden);
    }
    if let Some(origin) = origin {
        if !origin.eq_ignore_ascii_case(&format!("http://{host}")) {
            return Err(Error::Forbidden);
        }
        headers.push(("Origin", origin));
    }
    let length = length.unwrap_or(0);
    if matches!(method, "GET" | "HEAD") && length != 0 {
        return Err(Error::BadRequest);
    }
    Ok(Request {
        method,
        target,
        headers,
        length,
    })
}

fn read_request(client: &mut TcpStream, port: u16) -> Result<Vec<u8>, Error> {
    let mut bytes = Vec::with_capacity(4096);
    let mut chunk = [0; 4096];
    let end = loop {
        let n = client.read(&mut chunk).map_err(|_| Error::BadRequest)?;
        if n == 0 {
            return Err(Error::BadRequest);
        }
        let scan_start = bytes.len().saturating_sub(3);
        bytes.extend_from_slice(&chunk[..n]);
        if let Some(relative_end) = scan::header_end(&bytes[scan_start..]) {
            let end = scan_start + relative_end;
            if end > MAX_HEADER {
                return Err(Error::TooLarge);
            }
            break end;
        }
        if bytes.len() > MAX_HEADER {
            return Err(Error::TooLarge);
        }
    };
    let request = parse_header(&bytes[..end], port)?;
    let total = end + request.length;
    if bytes.len() > total {
        return Err(Error::BadRequest);
    }
    while bytes.len() < total {
        let remaining = (total - bytes.len()).min(chunk.len());
        let n = client
            .read(&mut chunk[..remaining])
            .map_err(|_| Error::BadRequest)?;
        if n == 0 {
            return Err(Error::BadRequest);
        }
        bytes.extend_from_slice(&chunk[..n]);
    }
    Ok(bytes)
}

fn forward(client: &mut TcpStream, backend: u16, gateway_port: u16) -> Result<(), Error> {
    let bytes = read_request(client, gateway_port)?;
    let end = scan::header_end(&bytes).ok_or(Error::BadRequest)?;
    let req = parse_header(&bytes[..end], gateway_port)?;
    let address = format!("127.0.0.1:{backend}");
    let mut upstream = TcpStream::connect(&address).map_err(|_| Error::Upstream)?;
    upstream
        .set_read_timeout(Some(TIMEOUT))
        .map_err(|_| Error::Upstream)?;
    upstream
        .set_write_timeout(Some(TIMEOUT))
        .map_err(|_| Error::Upstream)?;
    let mut head = format!(
        "{} {} HTTP/1.1\r\nHost: {}\r\nConnection: close\r\nContent-Length: {}\r\n",
        req.method, req.target, address, req.length
    );
    for (name, value) in req.headers {
        if name.eq_ignore_ascii_case("origin") {
            head.push_str(&format!("Origin: http://{address}\r\n"));
        } else {
            head.push_str(name);
            head.push_str(": ");
            head.push_str(value);
            head.push_str("\r\n");
        }
    }
    head.push_str("\r\n");
    upstream
        .write_all(head.as_bytes())
        .map_err(|_| Error::Upstream)?;
    upstream
        .write_all(&bytes[end..])
        .map_err(|_| Error::Upstream)?;
    // The upstream controls its own HTTP response framing. It was asked to close
    // after this response, so bytes can be relayed without reinterpreting them.
    // After relaying response bytes, an error must close the connection rather
    // than append a second HTTP response to a partially delivered message.
    let _ = io::copy(&mut upstream, client);
    Ok(())
}

fn reject(client: &mut TcpStream, error: Error) {
    let status = match error {
        Error::BadRequest => "400 Bad Request",
        Error::TooLarge => "413 Payload Too Large",
        Error::Forbidden => "403 Forbidden",
        Error::Method => "405 Method Not Allowed",
        Error::Unsupported => "501 Not Implemented",
        Error::Upstream => "502 Bad Gateway",
    };
    let body = status.as_bytes();
    let _ = write!(
        client,
        "HTTP/1.1 {status}\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n\r\n",
        body.len()
    );
    let _ = client.write_all(body);
}

fn port(name: &str, default: u16) -> u16 {
    match std::env::var(name) {
        Ok(value) => value.parse().unwrap_or_else(|_| panic!("invalid {name}")),
        Err(_) => default,
    }
}

fn main() -> io::Result<()> {
    let gateway = port("SNS_GATEWAY_PORT", 8081);
    let backend = port("SNS_PORT", 8080);
    assert!(
        gateway != backend && backend != 0,
        "gateway and backend ports must differ"
    );
    let listener = TcpListener::bind(("127.0.0.1", gateway))?;
    let gateway = listener.local_addr()?.port();
    println!(
        "Rust/assembly HTTP gateway listening on http://127.0.0.1:{gateway} → http://127.0.0.1:{backend}"
    );
    println!("HTTP parsing backend: {}", scan::backend_name());
    let active = Arc::new(AtomicUsize::new(0));
    for client in listener.incoming() {
        let mut client = client?;
        client.set_read_timeout(Some(TIMEOUT))?;
        client.set_write_timeout(Some(TIMEOUT))?;
        if active.fetch_add(1, Ordering::AcqRel) >= MAX_CONNECTIONS {
            active.fetch_sub(1, Ordering::AcqRel);
            let _ = client.write_all(b"HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
            continue;
        }
        let active = active.clone();
        std::thread::spawn(move || {
            if let Err(err) = forward(&mut client, backend, gateway) {
                reject(&mut client, err);
            }
            active.fetch_sub(1, Ordering::AcqRel);
        });
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn accepts_and_rejects_framing() {
        let good = b"POST /posts HTTP/1.1\r\nHost: 127.0.0.1:8081\r\nContent-Length: 12\r\n\r\n";
        assert_eq!(parse_header(good, 8081).unwrap().length, 12);
        for extra in [
            "Content-Length: 1\r\nContent-Length: 2",
            "Transfer-Encoding: chunked",
            "Content-Length: +1",
            "X-Test: ok\r\n folded",
            "Connection: Authorization",
        ] {
            let raw = format!("POST /posts HTTP/1.1\r\nHost: localhost:8081\r\n{extra}\r\n\r\n");
            assert!(parse_header(raw.as_bytes(), 8081).is_err(), "{extra}");
        }
        assert!(matches!(
            parse_header(b"GET / HTTP/1.1\r\nHost: example.test\r\n\r\n", 8081),
            Err(Error::Forbidden)
        ));
        assert!(matches!(parse_header(b"POST /users HTTP/1.1\r\nHost: 127.0.0.1:8081\r\nOrigin: https://example.test\r\n\r\n", 8081), Err(Error::Forbidden)));
    }

    #[test]
    fn assembly_validation_is_used_by_http_parser() {
        let accepted = b"POST /posts HTTP/1.1\r\nHost: localhost:8081\r\nContent-Length: 16384\r\nX-Long: abcdefghijklmnopqrstuvwxyz0123456789\r\n\r\n";
        assert_eq!(parse_header(accepted, 8081).unwrap().length, MAX_BODY);
        let too_large = b"POST /posts HTTP/1.1\r\nHost: localhost:8081\r\nContent-Length: 9999999999999999999999999999\r\n\r\n";
        assert!(matches!(
            parse_header(too_large, 8081),
            Err(Error::TooLarge)
        ));
        let malformed = b"POST /posts HTTP/1.1\r\nHost: localhost:8081\r\nContent-Length: 9999999999999999999999999999x\r\n\r\n";
        assert!(matches!(
            parse_header(malformed, 8081),
            Err(Error::BadRequest)
        ));
        for lane in 0..64 {
            let long = format!(
                "GET / HTTP/1.1\r\nHost: localhost:8081\r\nX-Long: {}\r\n\r\n",
                "x".repeat(64)
            );
            let mut header = long.into_bytes();
            let start = header.windows(8).position(|w| w == b"X-Long: ").unwrap() + 8;
            header[start + lane] = 0x7f;
            assert!(
                matches!(parse_header(&header, 8081), Err(Error::BadRequest)),
                "invalid byte in lane {lane}"
            );
        }
    }
}
