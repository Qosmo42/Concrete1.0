import Link from "next/link";
export default function NotFound() { return <div className="notice"><h1>This page isn't here</h1><p className="lead">The link may be old or mistyped.</p><Link href="/" className="btn">Go to the start</Link></div>; }
