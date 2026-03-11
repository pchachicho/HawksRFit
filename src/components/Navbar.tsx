import { Link, useLocation } from "react-router-dom";

function Navbar() {
  const location = useLocation();

  const isActive = (path: string) =>
    location.pathname === path
      ? "text-slate-900 font-semibold"
      : "text-slate-600";
  return (
    <nav
      className="w-full border-b border-slate-200 bg-white/90 backdrop-blur px-4 py-3"
      aria-label="Main navigation"
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between">
        <Link
          to="/"
          className="text-lg font-semibold text-slate-900 hover:text-slate-700"
          title="Go to HawksRFit home"
        >
          HawksRFit
        </Link>
        <ul className="flex gap-5 text-sm">
          <li>
            <Link
              to="/"
              className={`${isActive("/")} hover:text-slate-900`}
              title="Go to Home page"
            >
              Home
            </Link>
          </li>
          <li>
            <Link
              to="/equipment"
              className={`${isActive("/equipment")} hover:text-slate-900`}
              title="Browse gym equipment"
            >
              Equipment
            </Link>
          </li>
          <li>
            <Link
              to="/leaderboards"
              className={`${isActive("/leaderboards")} hover:text-slate-900`}
              title="View leaderboards"
            >
              Leaderboards
            </Link>
          </li>
          <li>
            <Link
              to="/workout-split"
              className={`${isActive("/workout-split")} hover:text-slate-900`}
              title="See workout split"
            >
              Workout Split
            </Link>
          </li>
          <li>
            <Link
              to="/rec-updates"
              className={`${isActive("/rec-updates")} hover:text-slate-900`}
              title="View Rec Center updates"
            >
              Rec Updates
            </Link>
          </li>
          <li>
            <Link
              to="/profile"
              className={`${isActive("/profile")} hover:text-slate-900`}
              title="View your profile"
            >
              Profile
            </Link>
          </li>
          <li>
            <Link
              to="/login"
              className={`${isActive("/login")} hover:text-slate-900`}
              title="Log in to HawksRFit"
            >
              Login
            </Link>
          </li>
        </ul>
      </div>
    </nav>
  );
}

export default Navbar;
