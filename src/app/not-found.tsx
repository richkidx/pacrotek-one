import Link from "next/link";
export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6 text-center">
      <div><h1 className="text-xl font-semibold">Not found</h1><p className="mt-2 text-sm text-muted-foreground">The record or page you requested does not exist or has been removed.</p><Link href="/" className="mt-4 inline-block text-sm text-primary hover:underline">Back to dashboard</Link></div>
    </div>
  );
}
