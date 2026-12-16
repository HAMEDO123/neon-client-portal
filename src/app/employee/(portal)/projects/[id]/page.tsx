import { notFound } from "next/navigation";
import { getProjectById } from "@/lib/queries";
import { requireEmployee } from "@/lib/employee-session";
import { updateProjectOverview, updateProjectSettings } from "@/lib/actions/project-actions";
import { TextInput, TextArea, Select, Checkbox } from "@/components/admin/fields";
import { SaveButton } from "@/components/admin/form-buttons";
import { PROJECT_STAGES, PIPELINE_STATUSES } from "@/lib/constants";
import { sellers } from "@/lib/sales-queries";
import { UploadForm } from "@/components/admin/upload-form";
import { ProjectGlance } from "@/components/admin/project-glance";

// A project's details, from the team's side.
//
// The manager's own Overview screen with **one section removed**: the Danger
// Zone, which permanently deletes the project and every file it holds — cover,
// renders, drawings, documents, materials, furniture — and cannot be undone.
//
// That is why this tab is written out rather than re-exported like the others.
// `deleteProject` deliberately kept `requireAdmin` when the rest of the project
// actions moved to `requireStaff`, so re-exporting the manager's page would put
// a button on this screen that throws Unauthorized on every press — which reads
// as a broken platform rather than as a boundary, and is the worse of the two.
//
// Everything else is the same screen, calling the same actions.
function toDateInput(date: Date | null) {
  if (!date) return "";
  return date.toISOString().slice(0, 10);
}

export default async function EmployeeProjectOverviewPage({ params }: { params: Promise<{ id: string }> }) {
  await requireEmployee();

  const { id } = await params;
  const project = await getProjectById(id);
  if (!project) notFound();
  const team = await sellers();

  return (
    <div className="flex flex-col gap-8">
      <ProjectGlance projectId={project.id} portal="/employee" />

      <section>
        <h2 className="text-lg font-semibold text-ink">Project Details</h2>
        <UploadForm
          action={updateProjectOverview.bind(null, project.id)}
          className="glass mt-4 flex flex-col gap-4 rounded-2xl p-6"
          resetOnSuccess={false}
        >
          {/* Side by side where there is room; stacked on a phone, where the
              file picker will not shrink below its own text. */}
          <div className="flex flex-col gap-4 sm:flex-row">
            <div
              className="h-24 w-36 shrink-0 rounded-xl bg-cover bg-center bg-ink/5"
              style={project.coverImageUrl ? { backgroundImage: `url(${project.coverImageUrl})` } : undefined}
            />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <label className="mb-1 block text-xs font-medium text-ink/50">
                {project.coverImageUrl ? "Replace cover image" : "Upload cover image"}
              </label>
              <input
                type="file"
                name="coverImage"
                accept="image/jpeg,image/png,image/webp,image/avif"
                className="w-full max-w-full text-xs"
              />
              {project.coverImageUrl && (
                <label className="mt-1 flex items-center gap-2 text-xs text-ink/50">
                  <input type="checkbox" name="removeCoverImage" className="h-3.5 w-3.5" />
                  Remove current cover image
                </label>
              )}
            </div>
          </div>

          <TextInput label="Project Name" name="name" defaultValue={project.name} />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <TextInput label="Client Name" name="clientName" defaultValue={project.clientName} />
            <TextInput label="Client Email" name="clientEmail" defaultValue={project.clientEmail ?? ""} required={false} />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <TextInput label="Client Phone" name="clientPhone" defaultValue={project.clientPhone ?? ""} required={false} />
            <TextInput label="Delivery Date" name="deliveryDate" type="date" defaultValue={toDateInput(project.deliveryDate)} required={false} />
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <TextInput label="Location" name="location" defaultValue={project.location ?? ""} required={false} />
            <TextInput label="Area" name="area" defaultValue={project.area ?? ""} required={false} />
            <TextInput label="Project Type" name="projectType" defaultValue={project.projectType ?? ""} required={false} />
          </div>
          <TextArea label="Description" name="description" defaultValue={project.description ?? ""} />

          <div className="grid grid-cols-1 gap-4 border-t border-ink/8 pt-4 sm:grid-cols-3">
            <Select label="Pipeline Status" name="pipelineStatus" defaultValue={project.pipelineStatus} options={[...PIPELINE_STATUSES]} />
            <Select label="Journey Stage" name="currentStage" defaultValue={project.currentStage} options={[...PROJECT_STAGES]} />
            <TextInput
              label="Completion %"
              name="completionPercent"
              type="number"
              defaultValue={project.completionPercent}
              required={false}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 border-t border-ink/8 pt-4 sm:grid-cols-2">
            <Select
              label="Sold by"
              name="soldById"
              defaultValue={project.soldById ?? ""}
              options={[
                { value: "", label: "Not recorded" },
                ...team.map((person) => ({ value: person.id, label: person.name })),
              ]}
            />
            <TextInput
              label="Sold on"
              name="soldOn"
              type="date"
              defaultValue={toDateInput(project.soldOn)}
              required={false}
            />
          </div>
          <p className="-mt-2 text-xs text-ink/45">
            This project counts as a sale for whoever is picked here, in the month of the date beside it. Leave the
            date empty and today is used.
          </p>

          <div>
            <SaveButton label="Save Details" />
          </div>
        </UploadForm>
      </section>

      <section>
        <h2 className="text-lg font-semibold text-ink">Client Visibility Settings</h2>
        <p className="mt-1 text-sm text-ink/50">Control exactly what this client sees and can download.</p>
        <form action={updateProjectSettings.bind(null, project.id)} className="glass mt-4 flex flex-col gap-3 rounded-2xl p-6">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Checkbox
              label="Show Execution Pricing"
              name="showPricing"
              defaultChecked={project.showPricing}
              description="Hide entirely until the proposal is ready."
            />
            <Checkbox
              label="Show Detailed Pricing Breakdown"
              name="showDetailedPricing"
              defaultChecked={project.showDetailedPricing}
              description="Otherwise only the total is shown."
            />
            <Checkbox
              label="Show BOQ Quantities"
              name="showBoqQuantities"
              defaultChecked={project.showBoqQuantities}
            />
            <Checkbox label="Show BOQ Unit Prices" name="showBoqPrices" defaultChecked={project.showBoqPrices} />
            <Checkbox
              label="Allow File Downloads"
              name="allowDownloads"
              defaultChecked={project.allowDownloads}
              description="Drawings, documents, and the handover package."
            />
            <Checkbox
              label="Enable Watermark"
              name="watermarkEnabled"
              defaultChecked={project.watermarkEnabled}
              description="Overlays “NEON DESIGN — CONFIDENTIAL” on renders."
            />
            <Checkbox
              label="Share the Proposal Secured"
              name="secureShare"
              defaultChecked={project.secureShare}
              description="The client’s own name and phone across every screen, no downloads, no share button, no print, and the page hides when they switch away. Turns downloads off and the watermark on."
              className="sm:col-span-2"
            />
          </div>
          <div>
            <SaveButton label="Save Settings" />
          </div>
        </form>
      </section>
    </div>
  );
}
