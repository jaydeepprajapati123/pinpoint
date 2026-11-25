export function RoomSkeleton() {
  return (
    <div className="flex flex-1 flex-col" aria-label="Loading room">
      <div className="h-14 border-b bg-background" />
      <div className="flex flex-1 animate-pulse flex-col gap-4 p-4 md:flex-row">
        <div className="min-h-64 flex-1 rounded-xl bg-muted" />
        <div className="h-64 rounded-xl bg-muted md:w-80" />
      </div>
    </div>
  );
}
