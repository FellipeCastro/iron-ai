"use client";

import { UserAvatar, useClerk, useUser } from "@clerk/nextjs";
import { Pencil } from "lucide-react";
import { Suspense } from "react";
import { cn } from "@/lib/utils";
import { AvatarSkeleton, ProfileSkeleton } from "./page-skeleton";
import { panelClass } from "./ui";

/** Photo, name and e-mail; opens Clerk's profile. If Clerk fails on the server, the skeleton is the fallback and the page still renders. */
export function ProfileCard() {
  return (
    <Suspense fallback={<ProfileSkeleton />}>
      <Profile />
    </Suspense>
  );
}

function Profile() {
  const { user } = useUser();
  const { openUserProfile } = useClerk();
  if (!user) return <ProfileSkeleton />;

  const email = user.primaryEmailAddress?.emailAddress;
  return (
    <button
      type="button"
      onClick={() => openUserProfile()}
      className={cn(panelClass, "flex w-full items-center gap-4 p-4 text-left transition-colors outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:px-6 sm:py-5")}
    >
      <span className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-secondary">
        <UserAvatar fallback={<AvatarSkeleton className="size-14" />} appearance={{ elements: { userAvatarBox: "size-14", avatarBox: "size-14" } }} />
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[16px] leading-5 font-bold sm:text-[17px]">{user.fullName || email}</span>
        {user.fullName && email && <span className="mt-0.5 block truncate text-[13px] leading-5 text-muted-foreground">{email}</span>}
        <span className="mt-0.5 flex items-center gap-1.5 text-[12px] leading-5 font-semibold">
          <Pencil className="size-3" aria-hidden /> Editar perfil
        </span>
      </span>
    </button>
  );
}
