import Link from "next/link";
export default function Forbidden() {
  return (
    <div className="flex min-h-screen items-center justify-center p-6 text-center">
      <div><h1 className="text-xl font-semibold">Access restricted</h1><p className="mt-2 text-sm text-muted-foreground">Your role does not include access to this area. Contact your system administrator if you need it.</p><Link href="/" className="mt-4 inline-block text-sm text-primary hover:underline">Back to dashboard</Link></div>
    </div>
  );
}
