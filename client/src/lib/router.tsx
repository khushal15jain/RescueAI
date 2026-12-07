import React, { createContext, useContext, useEffect, useState, useCallback } from "react";

interface RouterContextValue {
  path: string;
  search: string;
  navigate: (to: string) => void;
}

const RouterContext = createContext<RouterContextValue | null>(null);

export function RouterProvider({ children }: { children: React.ReactNode }) {
  const [locationState, setLocationState] = useState(() => ({
    path: window.location.pathname,
    search: window.location.search,
  }));

  useEffect(() => {
    const onPopState = () => {
      setLocationState({
        path: window.location.pathname,
        search: window.location.search,
      });
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const navigate = useCallback((to: string) => {
    if (to.startsWith("#")) {
      const target = document.getElementById(to.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: "smooth" });
      }
      return;
    }

    const [nextPath, nextQuery] = to.split("?");
    const [cleanPath, hashPart] = nextPath.split("#");
    const targetUrl =
      (cleanPath || "/") +
      (nextQuery ? `?${nextQuery}` : "") +
      (hashPart ? `#${hashPart}` : "");

    window.history.pushState({}, "", targetUrl);
    setLocationState({
      path: cleanPath || "/",
      search: nextQuery ? `?${nextQuery}` : "",
    });

    if (hashPart) {
      setTimeout(() => {
        const el = document.getElementById(hashPart);
        if (el) el.scrollIntoView({ behavior: "smooth" });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    }
  }, []);

  return (
    <RouterContext.Provider
      value={{
        path: locationState.path,
        search: locationState.search,
        navigate,
      }}
    >
      {children}
    </RouterContext.Provider>
  );
}

export function useRouter() {
  const ctx = useContext(RouterContext);
  if (!ctx) throw new Error("useRouter must be used inside RouterProvider");
  return ctx;
}
