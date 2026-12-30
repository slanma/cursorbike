import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
  useRouterState,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { Header } from "../components/Header";
import { Footer } from "../components/Footer";
import { ListaSpravce } from "@/components/ListaSpravce";
import { Toaster } from "../components/ui/sonner";
import { KosikProvider } from "@/lib/kosik";
import { CookieLista } from "@/components/CookieLista";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: unknown; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Cursorbike — kola, elektrokola a servis v Kravařích" },
      {
        name: "description",
        content: "Prodejna a servis jízdních kol Cursorbike. Osobní přístup, vybraná kola a elektrokola skladem.",
      },
      { name: "author", content: "Cursorbike" },
      { property: "og:title", content: "Cursorbike — kola, elektrokola a servis" },
      { property: "og:description", content: "Prodejna a servis jízdních kol v Kravařích." },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "Cursorbike" },
      { property: "og:locale", content: "cs_CZ" },
      // Bez og:image se web sdílí bez náhledu — na Facebooku i v Messengeru
      // se pak zobrazí jen holý odkaz.
      { property: "og:image", content: "https://cursorbike.cz/og-cursorbike.png" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: "Cursorbike — prodejna a servis jízdních kol" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: "https://cursorbike.cz/og-cursorbike.png" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700&family=Barlow:wght@400;500;600;700&display=swap",
      },
      { rel: "icon", type: "image/png", href: "/favicon.png" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="cs">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  // Správa má vlastní hlavičku. Menu e-shopu by v ní jen mátlo.
  const jeSprava = useRouterState({ select: (s) => /^\/admin(\/|$)/.test(s.location.pathname) });

  return (
    <QueryClientProvider client={queryClient}>
      <KosikProvider>
        <div className="flex min-h-screen flex-col">
          {!jeSprava && <ListaSpravce />}
          {!jeSprava && <Header />}
          <main className="flex-1">
            {/* Required: nested routes render here. Removing <Outlet /> breaks all child routes. */}
            <Outlet />
          </main>
          {!jeSprava && <Footer />}
        </div>
        <Toaster />
        {!jeSprava && <CookieLista />}
      </KosikProvider>
    </QueryClientProvider>
  );
}
