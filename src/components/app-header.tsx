import { Show, SignInButton, UserButton } from "@clerk/react";
import { Link } from "@tanstack/react-router";
import { PencilIcon } from "lucide-react";
import { useState } from "react";
import { NameDialog } from "@/components/name-dialog";
import { Button } from "@/components/ui/button";
import { useMe } from "@/lib/account";
import { cn } from "@/lib/utils";

function Logo() {
  return (
    <svg viewBox="0 0 32 32" className="size-7" aria-hidden="true">
      <rect width="32" height="32" rx="7" fill="#1b1f27" />
      <rect x="5" y="6" width="5" height="5" rx="1.2" fill="#ff6b6b" />
      <rect x="13.5" y="6" width="5" height="5" rx="1.2" fill="#2b313c" />
      <rect x="22" y="6" width="5" height="5" rx="1.2" fill="#ff6b6b" />
      <rect x="5" y="13.5" width="5" height="5" rx="1.2" fill="#2b313c" />
      <rect x="13.5" y="13.5" width="5" height="5" rx="1.2" fill="#ffb54d" />
      <rect x="22" y="13.5" width="5" height="5" rx="1.2" fill="#2b313c" />
      <rect x="5" y="21" width="5" height="5" rx="1.2" fill="#4fc3f7" />
      <rect x="13.5" y="21" width="5" height="5" rx="1.2" fill="#4fc3f7" />
      <rect x="22" y="21" width="5" height="5" rx="1.2" fill="#4fc3f7" />
    </svg>
  );
}

const nav = [
  { to: "/", label: "Browse" },
  { to: "/library", label: "My library" },
  { to: "/about", label: "About" },
] as const;

export function AppHeader() {
  const me = useMe();
  const [nameOpen, setNameOpen] = useState(false);
  return (
    <header className="sticky top-0 z-20 border-b bg-background/90 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-4 px-4 sm:gap-6 sm:px-6">
        <Link to="/" className="flex items-center gap-2.5 font-semibold tracking-tight">
          <Logo />
          <span className="hidden sm:inline">Drum Patterns</span>
        </Link>
        <nav className="flex items-center gap-1">
          {nav.map((n) => (
            <Link
              key={n.to}
              to={n.to}
              activeOptions={{ exact: n.to === "/", includeSearch: false }}
              className={cn(
                "rounded-lg px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                "data-[status=active]:bg-secondary data-[status=active]:text-foreground",
              )}
            >
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2.5">
          <Show when="signed-out">
            <SignInButton mode="modal">
              <Button variant="outline" size="sm">
                Sign in
              </Button>
            </SignInButton>
          </Show>
          <Show when="signed-in">
            {me.data?.name && <span className="hidden text-sm text-muted-foreground sm:inline">{me.data.name}</span>}
            {/* Clerk takes the menu items once, when the button mounts: the name, once loaded or changed, mounts it again.
                The menu is where a phone shows the name, as the header has no room for it. */}
            <UserButton key={me.data?.name ?? ""}>
              <UserButton.MenuItems>
                <UserButton.Action
                  label={me.data?.name ? `Your name: ${me.data.name}` : "Your name"}
                  labelIcon={<PencilIcon className="size-4" />}
                  onClick={() => setNameOpen(true)}
                />
              </UserButton.MenuItems>
            </UserButton>
          </Show>
        </div>
      </div>
      {nameOpen && me.data && <NameDialog onOpenChange={setNameOpen} />}
    </header>
  );
}
