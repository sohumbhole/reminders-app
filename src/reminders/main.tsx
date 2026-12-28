import { createRoot } from "react-dom/client";
import "../shared/theme.css";
import "./reminders.css";
import { Gate } from "../shared/Gate";
import { Perch } from "./Perch";

createRoot(document.getElementById("root")!).render(<Gate mon={163}><Perch /></Gate>);
