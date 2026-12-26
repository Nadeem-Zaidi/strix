import { Outlet, Route, Routes } from "react-router-dom";
import { JoinWorkspacePage } from "@/features/workspaces/components/join_workspace_page";
import { WorkspaceSettingsPage } from "@/features/workspaces/components/workspace_settings_page";
import { AppShell } from "@/app/app_shell";
import { AuthMain } from "@/features/auth/components/auth_page";
import { RequireAuth } from "@/features/auth/components/require_auth";
import { HomeChat } from "@/features/chat/components/home_chat";
import { S3FolderBrowser } from "@/features/storage/components/file_explorer";
import { AgentsPage } from "@/features/agents/components/agents_page";
import { AgentEditor } from "@/features/agents/components/agent_editor";
import { PipelinesPage } from "@/features/pipelines/components/pipelines_page";
import { PipelineEditor } from "@/features/pipelines/components/pipeline_editor";
import { WorkflowEditor } from "@/features/pipelines/components/workflow_editor";
import { StudioPage } from "@/features/studio/components/studio_page";
import { StudioEditor } from "@/features/studio/components/studio_editor";
import { AppsPage } from "@/features/apps/components/apps_page";
import { AppEditor } from "@/features/apps/components/app_editor";
import { AppViewer } from "@/features/apps/components/app_viewer";
import { AutomationsPage } from "@/features/automations/components/automations_page";
import { LocalKnowledgePage } from "@/features/local_knowledge/components/local_knowledge_page";
import { NativeAgentsPage } from "@/features/native_agents/components/native_agents_page";
import { SearchPage } from "@/features/insights/components/search_page";
import { UsagePage } from "@/features/insights/components/usage_page";
import { BillingPage } from "@/features/billing/components/billing_page";
import { ApiKeysPage } from "@/features/settings/components/api_keys_page";
import { MemoryPage } from "@/features/settings/components/memory_page";
import { AppearancePage } from "@/features/settings/components/appearance_page";
import { SkillsPage } from "@/features/skills/components/skills_page";
import { DocumentStylePage } from "@/features/documents/components/document_style_page";
import { ModelsPage } from "@/features/marketplace/components/models_page";
import { ModelDetailPage } from "@/features/marketplace/components/model_detail_page";
import { CreditsPage } from "@/features/marketplace/components/credits_page";
import { DeveloperPage } from "@/features/marketplace/components/developer_page";
import { EarningsPage } from "@/features/marketplace/components/earnings_page";
import { CatalogAdminPage } from "@/features/marketplace/components/catalog_admin_page";
import { ServerSettingsPage } from "@/features/settings/components/server_settings_page";
import { ModelSourceSetup } from "@/features/settings/components/model_source";

// Everything except "/" needs a signed-in user with a verified phone.
// After sign-in, users who haven't chosen where their models come from are
// asked once (app models, credits or their own API keys).
const Protected = () => (
  <RequireAuth>
    <Outlet />
    <ModelSourceSetup />
  </RequireAuth>
);

function App() {
  return (
    <Routes>
      <Route path="/" element={<AuthMain />} />
      <Route element={<Protected />}>
        <Route path="/chathome" element={<HomeChat />} />
        <Route path="/file_explorer" element={<S3FolderBrowser />} />
        <Route element={<AppShell />}>
          <Route path="/agents" element={<AgentsPage />} />
          <Route path="/agents/:id" element={<AgentEditor />} />
          <Route path="/pipelines" element={<PipelinesPage />} />
          <Route path="/pipelines/new-workflow" element={<WorkflowEditor />} />
          <Route path="/pipelines/:id" element={<PipelineEditor />} />
          <Route path="/pipelines/:id/flow" element={<WorkflowEditor />} />
          <Route path="/reminders" element={<AutomationsPage />} />
          <Route path="/local-knowledge" element={<LocalKnowledgePage />} />
          <Route path="/studio" element={<StudioPage />} />
          <Route path="/studio/new" element={<StudioEditor />} />
          <Route path="/studio/:id" element={<StudioEditor />} />
          <Route path="/apps" element={<AppsPage />} />
          <Route path="/apps/new" element={<AppEditor />} />
          <Route path="/apps/:id" element={<AppEditor />} />
          <Route path="/native-agents" element={<NativeAgentsPage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/usage" element={<UsagePage />} />
          <Route path="/billing" element={<BillingPage />} />
          <Route path="/settings/keys" element={<ApiKeysPage />} />
          <Route path="/settings/memory" element={<MemoryPage />} />
          <Route path="/settings/appearance" element={<AppearancePage />} />
          <Route path="/settings/workspace" element={<WorkspaceSettingsPage />} />
          <Route path="/join/:token" element={<JoinWorkspacePage />} />
          <Route path="/skills" element={<SkillsPage />} />
          <Route path="/settings/documents" element={<DocumentStylePage />} />
          <Route path="/models" element={<ModelsPage />} />
          <Route path="/models/:author/:slug" element={<ModelDetailPage />} />
          <Route path="/credits" element={<CreditsPage />} />
          <Route path="/developer" element={<DeveloperPage />} />
          <Route path="/admin/earnings" element={<EarningsPage />} />
          <Route path="/admin/catalog" element={<CatalogAdminPage />} />
          <Route path="/settings/server" element={<ServerSettingsPage />} />
        </Route>
        {/* Custom apps at the address their owner chose. A new page above needs
            its first path segment added to RESERVED in the backend's
            core/apps/app_rules.ts, or it would hide an app with that address. */}
        <Route path="/:slug" element={<AppViewer />} />
      </Route>
    </Routes>
  );
}

export default App;
