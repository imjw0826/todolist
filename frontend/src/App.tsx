import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MotionConfig } from "framer-motion";
import { MindMap } from "./components/MindMap";
import { AdminLock } from "./components/AdminLock";
import { JevBar } from "./components/JevBar";

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000 } },
});

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      {/* Honour prefers-reduced-motion: springs and transforms are skipped. */}
      <MotionConfig reducedMotion="user">
        <div style={{ width: "100vw", height: "100vh", position: "relative" }}>
          <h1 className="app-title">todolist</h1>
          <AdminLock />
          <JevBar />
          <MindMap />
        </div>
      </MotionConfig>
    </QueryClientProvider>
  );
}
