import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function SetupNotice() {
  return (
    <Card className="border-amber-300 bg-amber-50 dark:bg-amber-950/30">
      <CardHeader>
        <CardTitle>Connect Supabase to get started</CardTitle>
        <CardDescription>
          Copy <code>.env.example</code> to <code>.env.local</code>, add your project URL and publishable
          key, run the SQL in <code>supabase/migrations</code>, then restart <code>npm run dev</code>. The
          README has step-by-step instructions.
        </CardDescription>
      </CardHeader>
    </Card>
  );
}
