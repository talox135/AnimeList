import { useEffect, useState } from "react";
import { FxLayer } from "./components/FxLayer";
import { UpdateBanner } from "./components/UpdateBanner";
import { Home } from "./screens/Home";
import { RoomScreen } from "./screens/RoomScreen";

function parsePath(path: string): { kind: "home" } | { kind: "room"; code: string; screen: boolean } {
  const m = path.match(/^\/(r|tv)\/([A-Za-z]{4})\/?$/);
  if (m) return { kind: "room", code: m[2].toUpperCase(), screen: m[1] === "tv" };
  return { kind: "home" };
}

export function App() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const onPop = () => setPath(location.pathname);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const route = parsePath(path);
  return (
    <>
      {route.kind === "room" ? <RoomScreen key={`${route.code}-${route.screen}`} code={route.code} asScreen={route.screen} /> : <Home />}
      <FxLayer />
      <UpdateBanner />
    </>
  );
}
