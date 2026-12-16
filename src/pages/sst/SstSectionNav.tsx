import { Activity, BarChart3, BookOpen, Building2, ClipboardList, FileText } from "lucide-react";
import { NavLink } from "react-router-dom";
import { cn } from "@/lib/utils";

const links = [
  { to: "/sst", label: "Fundação", icon: Building2, end: true },
  { to: "/sst/tecnico", label: "Cadastro técnico", icon: ClipboardList },
  { to: "/sst/operacao", label: "Operação", icon: Activity },
  { to: "/sst/gestao", label: "Gestão", icon: BarChart3 },
  { to: "/sst/biblioteca", label: "Biblioteca", icon: BookOpen },
  { to: "/sst/documentos", label: "Documentos", icon: FileText },
];

export function SstSectionNav() {
  return (
    <nav className="no-print flex flex-wrap gap-1.5 rounded-xl border border-border/60 bg-glass/40 p-1.5">
      {links.map((link) => (
        <NavLink
          key={link.to}
          to={link.to}
          end={link.end}
          className={({ isActive }) =>
            cn(
              "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors sm:text-sm",
              isActive
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:bg-accent hover:text-foreground",
            )
          }
        >
          <link.icon className="h-3.5 w-3.5" />
          {link.label}
        </NavLink>
      ))}
    </nav>
  );
}
