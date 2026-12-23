import { lazy, Suspense, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppShell } from './components/app/AppShell';
import { SmoothScroll } from './components/SmoothScroll';
import { LogoMark } from './components/ui/logo';
import { AuthProvider, useAuth } from './lib/auth';
import Landing from './pages/Landing';

const Login = lazy(() => import('./pages/Login'));
const Signup = lazy(() => import('./pages/Signup'));
const Home = lazy(() => import('./pages/Home'));
const NewLecture = lazy(() => import('./pages/NewLecture'));
const Lecture = lazy(() => import('./pages/Lecture'));

function FullScreenLoader() {
  return (
    <div className="grid min-h-screen place-items-center">
      <LogoMark className="animate-pulse" />
    </div>
  );
}

/** Signed-out visitors are sent to /login and returned to the page they asked for afterwards. */
function RequireAuth({ children }: { children: ReactNode }) {
  const { user, checking } = useAuth();
  const location = useLocation();
  if (checking) return <FullScreenLoader />;
  if (!user) {
    return <Navigate to="/login" replace state={{ next: location.pathname, youtubeUrl: (location.state as { youtubeUrl?: string } | null)?.youtubeUrl }} />;
  }
  return <>{children}</>;
}

/** Signed-in users skip the login and signup pages. */
function GuestOnly({ children }: { children: ReactNode }) {
  const { user, checking } = useAuth();
  const state = (useLocation().state ?? {}) as { next?: string; youtubeUrl?: string };
  if (checking) return <FullScreenLoader />;
  if (user) return <Navigate to={state.next || '/home'} replace state={{ youtubeUrl: state.youtubeUrl }} />;
  return <>{children}</>;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <SmoothScroll />
        <Suspense fallback={<FullScreenLoader />}>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
            <Route path="/signup" element={<GuestOnly><Signup /></GuestOnly>} />
            <Route element={<RequireAuth><AppShell /></RequireAuth>}>
              <Route path="/home" element={<Home />} />
              <Route path="/new" element={<NewLecture />} />
              <Route path="/lectures/:id" element={<Lecture />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
}
