"use client";

import { useCallback, useState, useTransition, type Dispatch, type SetStateAction } from "react";
import { useRouter } from "next/navigation";
import { isOffline, OFFLINE_MESSAGE } from "@/lib/connection";
import { useFlash, type Flash } from "@/components/app/notice";

export function useSyncedState<T>(value: T): [T, Dispatch<SetStateAction<T>>] {
  const [state, setState] = useState<T>(value);
  const [synced, setSynced] = useState<T>(value);
  if (value !== synced) {
    setSynced(value);
    setState(value);
  }
  return [state, setState];
}

export interface Actions {
  isPending: boolean;
  run: (action: () => Promise<void>) => void;
  runForResult: (action: () => Promise<boolean>) => Promise<boolean>;
  refused: (res: { error?: string; stale?: true }, message: string) => void;
  flash: Flash;
}

export function useActions(): Actions {
  const flash = useFlash();
  const router = useRouter();
  const [isPending, startAction] = useTransition();

  const lostConnection = useCallback(() => {
    flash("danger", "Connexion perdue. La modification n’a peut-être pas été enregistrée ; affichage des données les plus récentes.");
    router.refresh();
  }, [flash, router]);

  const run = useCallback(
    (action: () => Promise<void>) => {
      if (isOffline()) return flash("danger", OFFLINE_MESSAGE);
      startAction(async () => {
        try {
          await action();
        } catch {
          lostConnection();
        }
      });
    },
    [flash, lostConnection]
  );

  const runForResult = useCallback(
    (action: () => Promise<boolean>) => {
      if (isOffline()) {
        flash("danger", OFFLINE_MESSAGE);
        return Promise.resolve(false);
      }
      return new Promise<boolean>((resolve) =>
        startAction(async () => {
          try {
            resolve(await action());
          } catch {
            lostConnection();
            resolve(false);
          }
        })
      );
    },
    [flash, lostConnection]
  );

  const refused = useCallback(
    (res: { error?: string; stale?: true }, message: string) => {
      flash("danger", res.stale && res.error ? res.error : message);
      if (res.stale) router.refresh();
    },
    [flash, router]
  );

  return { isPending, run, runForResult, refused, flash };
}
