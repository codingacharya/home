/* Family Document Vault
 * Admin-only browser client. Database and Storage RLS policies are the security boundary.
 */
$(function () {
  const configured = window.SUPABASE_URL &&
    !window.SUPABASE_URL.includes("YOUR_") &&
    window.SUPABASE_PUBLISHABLE_KEY &&
    !window.SUPABASE_PUBLISHABLE_KEY.includes("YOUR_");

  if (!configured) {
    $("#loginError").removeClass("d-none").text("Add your Supabase URL and publishable key in js/config.js, then reload.");
    return;
  }

  const db = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_PUBLISHABLE_KEY);
  const bucket = window.STORAGE_BUCKET || "family-documents";
  let currentUser = null;
  let folders = [];
  let documents = [];
  let activeFolder = "all";

  const uploadModal = bootstrap.Modal.getOrCreateInstance(document.getElementById("uploadModal"));
  const folderModal = bootstrap.Modal.getOrCreateInstance(document.getElementById("folderModal"));
  const previewModal = bootstrap.Modal.getOrCreateInstance(document.getElementById("previewModal"));

  function toast(message) {
    $("#toastMessage").text(message);
    bootstrap.Toast.getOrCreateInstance(document.getElementById("appToast"), { delay: 3500 }).show();
  }
  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
  }
  function bytesLabel(bytes) {
    if (!bytes) return "";
    const units = ["B", "KB", "MB", "GB"]; let i = 0, n = bytes;
    while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
    return `${n.toFixed(i ? 1 : 0)} ${units[i]}`;
  }
  function dateLabel(value) {
    return value ? new Date(value).toLocaleDateString() : "—";
  }
  function setBusy($button, busy, label) {
    $button.prop("disabled", busy);
    $button.find(".btn-label").text(busy ? "Please wait..." : (label || "Sign in"));
    $button.find(".spinner-border").toggleClass("d-none", !busy);
  }
  function folderMap() {
    return new Map(folders.map(f => [f.id, f]));
  }
  function folderPath(folderId) {
    const map = folderMap(), parts = []; let f = map.get(folderId), guard = 0;
    while (f && guard++ < 30) { parts.unshift(f.name); f = f.parent_id ? map.get(f.parent_id) : null; }
    return parts.join(" / ");
  }
  function folderOptions(includeAll) {
    const sorted = [...folders].sort((a,b) => folderPath(a.id).localeCompare(folderPath(b.id)));
    return (includeAll ? '<option value="all">All folders</option>' : '') +
      sorted.map(f => `<option value="${f.id}">${escapeHtml(folderPath(f.id))}</option>`).join("");
  }

  async function loadFolders() {
    const { data, error } = await db.from("folders").select("id,name,parent_id,created_at").order("name");
    if (error) throw error;
    folders = data || [];
    renderFolders();
    $("#uploadFolder").html(folderOptions(false));
    $("#parentFolder").html('<option value="">Top-level folder</option>' + folderOptions(false));
  }

  async function ensureStarterFolders() {
    const { count, error } = await db.from("folders").select("*", { count: "exact", head: true });
    if (error) throw error;
    if (count > 0) return;
    const names = ["Me", "Wife", "Daughter", "Son", "Father", "Grandmother", "Grandfather", "Home", "Land", "Government", "Education", "Car", "Bike"];
    const rows = names.map(name => ({ name, parent_id: null }));
    const { error: insertError } = await db.from("folders").insert(rows);
    if (insertError) throw insertError;
  }

  function renderFolders() {
    const sorted = [...folders].sort((a,b) => folderPath(a.id).localeCompare(folderPath(b.id)));
    const html = sorted.map(f => {
      const depth = folderPath(f.id).split(" / ").length - 1;
      return `<button class="folder-link ${activeFolder === f.id ? "active" : ""}" data-folder="${f.id}" style="padding-left:${12 + depth * 15}px"><i class="bi bi-folder2 me-2"></i>${escapeHtml(f.name)}</button>`;
    }).join("");
    $("#folderList").html(html || '<div class="small text-secondary">No folders yet.</div>');
    $('[data-folder="all"]').toggleClass("active", activeFolder === "all");
    $("#totalFolders").text(folders.length);
  }

  async function loadDocuments() {
    const { data, error } = await db.from("documents")
      .select("id,folder_id,document_name,storage_path,mime_type,file_size,created_at")
      .order("created_at", { ascending: false });
    if (error) throw error;
    documents = data || [];
    $("#totalDocs").text(documents.length);
    $("#pdfCount").text(documents.filter(d => d.mime_type === "application/pdf").length);
    $("#imageCount").text(documents.filter(d => (d.mime_type || "").startsWith("image/")).length);
    renderDocuments();
  }

  function renderDocuments() {
    const query = ($("#searchInput").val() || "").trim().toLowerCase();
    const type = $("#typeFilter").val();
    const filtered = documents.filter(d => {
      const path = folderPath(d.folder_id);
      const matchesFolder = activeFolder === "all" || d.folder_id === activeFolder;
      const matchesQuery = !query || `${d.document_name} ${path} ${d.mime_type}`.toLowerCase().includes(query);
      const matchesType = !type || (type.endsWith("/") ? (d.mime_type || "").startsWith(type) : d.mime_type === type);
      return matchesFolder && matchesQuery && matchesType;
    });
    $("#resultCount").text(`${filtered.length} item${filtered.length === 1 ? "" : "s"}`);
    $("#listTitle").text(activeFolder === "all" ? "All documents" : folderPath(activeFolder));
    if (!filtered.length) {
      $("#documentsTable").html('<tr><td colspan="5" class="text-center text-secondary py-5"><i class="bi bi-folder2-open fs-2 d-block mb-2"></i>No documents found. Upload a file to get started.</td></tr>');
      return;
    }
    $("#documentsTable").html(filtered.map(d => {
      const isPdf = d.mime_type === "application/pdf";
      const icon = isPdf ? "bi-file-earmark-pdf text-danger" : "bi-file-earmark-image text-primary";
      return `<tr>
        <td><div class="d-flex align-items-center gap-2"><i class="bi ${icon} fs-4"></i><div class="min-w-0"><div class="fw-semibold text-truncate doc-name">${escapeHtml(d.document_name)}</div><small class="text-secondary">${bytesLabel(d.file_size)}</small></div></div></td>
        <td class="d-none d-md-table-cell small text-secondary">${escapeHtml(folderPath(d.folder_id))}</td>
        <td class="d-none d-lg-table-cell small">${escapeHtml((d.mime_type || "file").split("/").pop().toUpperCase())}</td>
        <td class="d-none d-md-table-cell small text-secondary">${dateLabel(d.created_at)}</td>
        <td class="text-end text-nowrap">
          <button class="btn btn-sm btn-light preview-btn" data-id="${d.id}" title="Preview"><i class="bi bi-eye"></i></button>
          <button class="btn btn-sm btn-light download-btn" data-id="${d.id}" title="Download"><i class="bi bi-download"></i></button>
          <button class="btn btn-sm btn-light text-danger delete-btn" data-id="${d.id}" title="Delete"><i class="bi bi-trash"></i></button>
        </td>
      </tr>`;
    }).join(""));
  }

  async function refreshAll() {
    await loadFolders();
    await loadDocuments();
  }

  async function showDocument(id, download) {
    const doc = documents.find(d => d.id === id);
    if (!doc) return;
    const { data, error } = await db.storage.from(bucket).createSignedUrl(doc.storage_path, 60, download ? { download: doc.document_name } : {});
    if (error) throw error;
    if (download) {
      const a = document.createElement("a");
      a.href = data.signedUrl;
      a.download = doc.document_name;
      a.target = "_blank";
      document.body.appendChild(a); a.click(); a.remove();
      return;
    }
    $("#previewTitle").text(doc.document_name);
    const url = escapeHtml(data.signedUrl);
    if (doc.mime_type === "application/pdf") {
      $("#previewBody").html(`<iframe class="preview-frame" src="${url}" title="PDF preview"></iframe>`);
    } else if ((doc.mime_type || "").startsWith("image/")) {
      $("#previewBody").html(`<img class="img-fluid preview-image" src="${url}" alt="Document preview">`);
    } else {
      $("#previewBody").html('<p class="text-secondary">Preview is not available for this file type.</p>');
    }
    previewModal.show();
  }

  $("#loginForm").on("submit", async function (e) {
    e.preventDefault();
    $("#loginError").addClass("d-none").text("");
    const $btn = $(this).find('button[type="submit"]');
    setBusy($btn, true);
    const { data, error } = await db.auth.signInWithPassword({
      email: $("#email").val().trim(),
      password: $("#password").val()
    });
    setBusy($btn, false);
    if (error) {
      $("#loginError").removeClass("d-none").text(error.message);
      return;
    }
    currentUser = data.user;
    await enterApp();
  });

  async function enterApp() {
    $("#loginView").addClass("d-none");
    $("#appView, #logoutBtn").removeClass("d-none");
    $("#userEmail").text(currentUser?.email || "");
    try {
      await ensureStarterFolders();
      await refreshAll();
    } catch (err) {
      toast(`Could not load vault: ${err.message}`);
    }
  }

  $("#logoutBtn").on("click", async function () {
    await db.auth.signOut();
    currentUser = null;
    documents = []; folders = [];
    $("#appView, #logoutBtn").addClass("d-none");
    $("#loginView").removeClass("d-none");
    $("#userEmail").text("");
  });

  $("#newFolderBtn").on("click", () => {
    $("#folderName").val("");
    $("#folderError").addClass("d-none");
    $("#parentFolder").html('<option value="">Top-level folder</option>' + folderOptions(false));
    folderModal.show();
  });

  $("#folderForm").on("submit", async function (e) {
    e.preventDefault();
    const name = $("#folderName").val().trim();
    const parent = $("#parentFolder").val() || null;
    if (!name) return;
    const { error } = await db.from("folders").insert({ name, parent_id: parent });
    if (error) {
      $("#folderError").removeClass("d-none").text(error.message);
      return;
    }
    folderModal.hide();
    await loadFolders();
    toast("Folder created.");
  });

  $("#uploadForm").on("submit", async function (e) {
    e.preventDefault();
    $("#uploadError").addClass("d-none").text("");
    const selected = Array.from($("#uploadFiles")[0].files || []);
    const folderId = $("#uploadFolder").val();
    if (!selected.length || !folderId) return;
    const maxBytes = 50 * 1024 * 1024;
    const allowed = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
    const invalid = selected.find(f => f.size > maxBytes || !allowed.includes(f.type));
    if (invalid) {
      $("#uploadError").removeClass("d-none").text(`${invalid.name}: unsupported type or file exceeds 50 MB.`);
      return;
    }
    $("#uploadSubmit").prop("disabled", true);
    $("#progressWrap").removeClass("d-none");
    let completed = 0, failures = [];
    for (const file of selected) {
      $("#uploadProgress").text(`Uploading ${completed + 1} of ${selected.length}: ${file.name}`);
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      const storagePath = `${currentUser.id}/${folderId}/${Date.now()}_${crypto.randomUUID()}_${safeName}`;
      const { error: uploadError } = await db.storage.from(bucket).upload(storagePath, file, {
        contentType: file.type, upsert: false
      });
      if (uploadError) {
        failures.push(`${file.name}: ${uploadError.message}`);
      } else {
        const { error: dbError } = await db.from("documents").insert({
          folder_id: folderId,
          document_name: file.name,
          storage_path: storagePath,
          mime_type: file.type,
          file_size: file.size
        });
        if (dbError) {
          await db.storage.from(bucket).remove([storagePath]);
          failures.push(`${file.name}: ${dbError.message}`);
        }
      }
      completed++;
      $("#progressBar").css("width", `${Math.round(completed / selected.length * 100)}%`);
    }
    $("#uploadSubmit").prop("disabled", false);
    $("#uploadProgress").text(`Finished: ${completed - failures.length} uploaded, ${failures.length} failed.`);
    await refreshAll();
    if (failures.length) $("#uploadError").removeClass("d-none").text(failures.join(" | "));
    else {
      toast(`${completed} document(s) uploaded.`);
      $("#uploadForm")[0].reset();
      setTimeout(() => uploadModal.hide(), 800);
    }
  });

  $("#documentsTable").on("click", ".preview-btn", async function () {
    try { await showDocument($(this).data("id"), false); } catch (e) { toast(e.message); }
  });
  $("#documentsTable").on("click", ".download-btn", async function () {
    try { await showDocument($(this).data("id"), true); } catch (e) { toast(e.message); }
  });
  $("#documentsTable").on("click", ".delete-btn", async function () {
    const id = $(this).data("id");
    const doc = documents.find(d => d.id === id);
    if (!doc || !confirm(`Delete "${doc.document_name}" permanently?`)) return;
    const { error: storageError } = await db.storage.from(bucket).remove([doc.storage_path]);
    if (storageError) { toast(storageError.message); return; }
    const { error } = await db.from("documents").delete().eq("id", id);
    if (error) { toast(error.message); return; }
    await loadDocuments();
    toast("Document deleted.");
  });

  $("#folderList").on("click", ".folder-link", function () {
    activeFolder = $(this).data("folder");
    renderFolders();
    renderDocuments();
  });
  $('[data-folder="all"]').on("click", function () {
    activeFolder = "all"; renderFolders(); renderDocuments();
  });
  $("#searchInput, #typeFilter").on("input change", renderDocuments);
  $("#clearFilters").on("click", function () {
    $("#searchInput").val(""); $("#typeFilter").val("");
    activeFolder = "all"; renderFolders(); renderDocuments();
  });
  $("#refreshBtn").on("click", async function () {
    try { await refreshAll(); toast("Vault refreshed."); } catch (e) { toast(e.message); }
  });

  db.auth.getSession().then(async ({ data, error }) => {
    if (error) return;
    if (data.session) {
      currentUser = data.session.user;
      await enterApp();
    }
  });
  db.auth.onAuthStateChange((_event, session) => {
    if (!session) {
      currentUser = null;
      $("#appView, #logoutBtn").addClass("d-none");
      $("#loginView").removeClass("d-none");
    }
  });
});
