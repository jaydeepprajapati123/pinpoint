import { HomeActions } from "@/components/home/home-actions";

/** Signed out: the login screen. Signed in (or a guest): pick one of your rooms or start a new one. */
export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-8 px-4 py-8 sm:py-14">
      <HomeActions />
    </main>
  );
}
