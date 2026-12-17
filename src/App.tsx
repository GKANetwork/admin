import {responseErrorMessage} from './apiErrors';
import CustomerEngagementPage from './components/CustomerEngagementPage';
import FeedbackFormsPage from './components/FeedbackFormsPage';
import EngagementPage from './components/EngagementPage';
import {useEventAccess} from './AuthGate';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BlobProviderType,
  DebugLogEntry,
  GhaGatewayConfigInfo,
  GhaProfile,
  LANDING_CATEGORIES,
  LandingCategory,
  normalizeLandingCategory,
  LandingSectionRecord,
  PendingImageUpload,
  SectionImageAsset,
  UpsertLandingSectionPayload,
} from './types/gha';
import { GhaGatewayClientFactory } from './services/ghaGatewayService';
import { MobileLandingPreview } from './components/MobileLandingPreview';
import { JavaBackendInspector } from './components/JavaBackendInspector';
import { LandingRecordsListingPage } from './components/LandingRecordsListingPage';
import { ResilientSectionImage } from './components/ResilientSectionImage';
import { LiveSeaweedS3Tester } from './components/LiveSeaweedS3Tester';
import { FormLiveCardPreview } from './components/FormLiveCardPreview';
import {
  Plus,
  Upload,
  Database,
  HardDrive,
  RotateCcw,
  X,
  Terminal,
  Copy,
  Check,
  ArrowLeft,
  LayoutList,
  Sparkles,
  CheckCircle2,
  CircleAlert,
  Smartphone,
  MessageSquare,
  BarChart3,
  Megaphone,
  Users,
} from 'lucide-react';

// When running locally on Mac (localhost / 127.0.0.1 / custom domain), only Landing Listing & AdminForm are shown.
// Advanced internal tabs (Storage & DB, Profiles & Java 17, SeaweedS3 tester) are retained for Google AI Studio preview.
const isAiStudioEnvironment = (): boolean => {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname;
  return host.includes('aistudio') || host.includes('run.app') || window.location.search.includes('studio=true');
};

type ActiveWorkspaceTab =
  | 'admin-manager'
  | 'history-listing'
  | 'mobile-preview'
  | 'storage-db'
  | 'java-code'
  | 'feedback'
  | 'analytics'
  | 'marketing'
  | 'community'
  | 'customer-engagement';

const primaryMenus = [
  { label: 'Customer Engagement', tab: 'customer-engagement' as const, icon: Users },
  { label: 'Mobile Landing Content', tab: 'history-listing' as const, icon: Smartphone },
  { label: 'Feedback', tab: 'feedback' as const, icon: MessageSquare },
  { label: 'Analytics', tab: 'analytics' as const, icon: BarChart3 },
  { label: 'Marketing', tab: 'marketing' as const, icon: Megaphone },
  { label: 'Community', tab: 'community' as const, icon: Users },
];

const comingSoonPages = {
  analytics: { title: 'Analytics', description: 'Explore engagement and performance for GHA mobile content.' },
  community: { title: 'Community', description: 'Connect with the GHA learner and clinician community.' },
};

export default function App() {
  const {can} = useEventAccess();
  const gatewayClient = GhaGatewayClientFactory.getClient();

  const isStudio = isAiStudioEnvironment();
  // By default, open Landing page which is the Listing page as requested
  const [activeTab, setActiveTab] = useState<ActiveWorkspaceTab>(can('events.read')?'history-listing':can('feedback.read')?'feedback':can('engagement.read')?'customer-engagement':'marketing');
  const [gatewayConfig, setGatewayConfig] = useState<GhaGatewayConfigInfo | null>(null);
  const [adminSections, setAdminSections] = useState<LandingSectionRecord[]>([]);
  const [publishedSections, setPublishedSections] = useState<LandingSectionRecord[]>([]);
  const [recentLogs, setRecentLogs] = useState<DebugLogEntry[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [refreshTrigger, setRefreshTrigger] = useState<number>(0);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [validationSuccessNotice, setValidationSuccessNotice] = useState<{
    category: string;
    eventYear: number;
    title: string;
    published: boolean;
    message: string;
    timestamp: string;
  } | null>(null);

  // Each uploaded image is an independent landing content item.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formCategory, setFormCategory] = useState<LandingCategory>(() => {
    try {
      const stored = localStorage.getItem('gha_last_category');
      const normalized = normalizeLandingCategory(stored);
      if (normalized) return normalized;
    } catch {}
    return 'Conference';
  });
  const [formEventYear, setFormEventYear] = useState<number>(2026);
  const [formPublished, setFormPublished] = useState<boolean>(can('events.publish'));
  const [retainedImages, setRetainedImages] = useState<SectionImageAsset[]>([]);
  const [pendingUploads, setPendingUploads] = useState<PendingImageUpload[]>([]);
  const [copyingSyncCmd, setCopyingSyncCmd] = useState<boolean>(false);
  const [copiedSyncCmd, setCopiedSyncCmd] = useState<boolean>(false);
  const [showTopBanner, setShowTopBanner] = useState<boolean>(true);

  const handleCopyMacSyncCommand = async () => {
    setCopyingSyncCmd(true);
    try {
      const res = await fetch('/api/v1/events/export/local-sync-command');
      if (!res.ok) throw new Error(await responseErrorMessage(res, 'Could not prepare the sync command. Please retry.'));
      const data = await res.json();
      await navigator.clipboard.writeText(data.command);
      setCopiedSyncCmd(true);
      showToast(
        'success',
        'Copied Mac Terminal Sync Command! Paste (Cmd+V) in your Mac terminal to extract directly into /Users/jayakumar/project/gha/mobile-app/code'
      );
      setTimeout(() => setCopiedSyncCmd(false), 3000);
    } catch {
      showToast('error', 'Failed to copy sync command');
    } finally {
      setCopyingSyncCmd(false);
    }
  };

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const formContainerRef = useRef<HTMLDivElement | null>(null);

  const showToast = (type: 'success' | 'error', message: string) => {
    setFeedbackBanner({ type, message });
    setTimeout(() => {
      setFeedbackBanner((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  };

  const fetchAllData = useCallback(async () => {
    if (!can('events.read')) { setLoading(false); return; }
    setLoading(true);
    try {
      const [cfg, allAdmin, pubOnly, logsData] = await Promise.all([
        gatewayClient.getGatewayConfig(),
        gatewayClient.getAllAdminSections(),
        gatewayClient.getPublishedMobileSections(),
        can('events.config') ? gatewayClient.getDebugLogs() : Promise.resolve([]),
      ]);
      setGatewayConfig(cfg);
      setAdminSections(allAdmin);
      setPublishedSections((pubOnly || []).filter((section) => section.published));
      setRecentLogs(logsData.slice(0, 10));
      setRefreshTrigger((prev) => prev + 1);
    } catch (err) {
      console.error(err);
      showToast('error', 'Failed to synchronize with GHA Gateway / GHA Admin Service');
    } finally {
      setLoading(false);
    }
  }, [gatewayClient]);

  useEffect(() => {
    fetchAllData();
  }, [fetchAllData]);

  const resetForm = (preferredCategory?: LandingCategory) => {
    setEditingId(null);
    if (preferredCategory) {
      setFormCategory(preferredCategory);
    }
    setFormEventYear(2026);
    setFormPublished(can('events.publish'));
    setRetainedImages([]);
    setPendingUploads([]);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleSelectSectionForEdit = async (section: LandingSectionRecord) => {
    if (!can('events.update')) { showToast('error','You do not have edit permission.'); return; }
    if (can('events.create')) setActiveTab('admin-manager');
    let latest = section;
    try {
      latest = await gatewayClient.getSectionById(section.id);
    } catch {
      // fallback to passed section
    }
    setEditingId(latest.id);
    const cleanCat = normalizeLandingCategory(latest.category) || latest.category;
    setFormCategory(cleanCat);
    try {
      localStorage.setItem('gha_last_category', cleanCat);
    } catch {}
    setFormEventYear(latest.eventYear || 2026);
    setFormPublished(latest.published);
    setRetainedImages(
      latest.images && latest.images.length > 0
        ? latest.images.map((image) => ({
            ...image,
            title: image.title || latest.title,
            description: image.description || latest.description,
            url: image.url || '',
          }))
        : [
            {
              blobPath: latest.imageBlobPath,
              previewUrl: latest.imagePreviewUrl,
              fileName: latest.imageFileName,
              mimeType: latest.imageMimeType,
              sizeBytes: latest.imageSizeBytes,
              title: latest.title,
              description: latest.description,
              url: latest.url || '',
            },
          ]
    );
    setPendingUploads([]);
    setTimeout(() => {
      formContainerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const handleMultiImageFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const filesArray: File[] = Array.from(fileList);
    const readPromises = filesArray.map(
      (file) =>
        new Promise<PendingImageUpload>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const dataUrl = reader.result as string;
            resolve({
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
              fileName: file.name,
              mimeType: file.type || 'image/jpeg',
              sizeBytes: file.size,
              base64Data: dataUrl,
              previewUrl: dataUrl,
              title: '',
              description: '',
              url: '',
            });
          };
          reader.onerror = reject;
          reader.readAsDataURL(file);
        })
    );

    try {
      const loadedUploads = await Promise.all(readPromises);
      setPendingUploads((prev) => [...prev, ...loadedUploads]);
    } catch {
      showToast('error', 'Failed to read one or more selected image files.');
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleRemoveRetainedImage = (blobPathToRemove: string) => {
    setRetainedImages((prev) => prev.filter((img) => img.blobPath !== blobPathToRemove));
  };

  const handleRemovePendingUpload = (idToRemove: string) => {
    setPendingUploads((prev) => prev.filter((item) => item.id !== idToRemove));
  };

  const handleRetainedImageChange = (blobPath: string, field: 'title' | 'description' | 'url', value: string) => {
    setRetainedImages((prev) => prev.map((image) => image.blobPath === blobPath ? { ...image, [field]: value } : image));
  };

  const handlePendingImageChange = (id: string, field: 'title' | 'description' | 'url', value: string) => {
    setPendingUploads((prev) => prev.map((image) => image.id === id ? { ...image, [field]: value } : image));
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const contentItems = [
      ...retainedImages.map((image) => ({ title: image.title || '', description: image.description || '' })),
      ...pendingUploads.map((image) => ({ title: image.title, description: image.description })),
    ];
    if (contentItems.length === 0) {
      showToast('error', 'Add at least one image content item before saving.');
      return;
    }
    const incompleteItem = contentItems.findIndex((item) => !item.title.trim() || !item.description.trim());
    if (incompleteItem >= 0) {
      showToast('error', `Add a title and description for image ${incompleteItem + 1}.`);
      return;
    }

    const savedCategory = formCategory;
    const savedYear = Number(formEventYear) || 2026;
    const isPub = formPublished;
    const catLabel = savedCategory === 'AHS' ? 'Course / AHS' : savedCategory;

    setSubmitting(true);
    try {
      const firstItem = contentItems[0];
      const payload: UpsertLandingSectionPayload = {
        category: formCategory,
        eventYear: savedYear,
        title: firstItem.title.trim(),
        description: firstItem.description.trim(),
        url: '',
        published: formPublished,
        retainedImages: retainedImages.map((image) => ({
          ...image,
          title: image.title?.trim() || '',
          description: image.description?.trim() || '',
          url: image.url?.trim() || '',
        })),
        uploadedImages: pendingUploads.map((u) => ({
          fileName: u.fileName,
          mimeType: u.mimeType,
          sizeBytes: u.sizeBytes,
          base64Data: u.base64Data,
          title: u.title.trim(),
          description: u.description.trim(),
          url: u.url.trim(),
        })),
      };

      if (!can(editingId ? 'events.update' : 'events.create')) throw new Error('You do not have permission to save this content.');
      let resultRecord: LandingSectionRecord;
      if (editingId) {
        resultRecord = await gatewayClient.updateLandingSection(editingId, payload);
      } else {
        resultRecord = await gatewayClient.createLandingSection(payload);
      }

      const totalImages = (resultRecord.images?.length || 0) + (pendingUploads.length || 0);
      const validationSummary = isPub
        ? `Published ${catLabel} (${savedYear}) content is available in the mobile app feed.`
        : `Saved ${catLabel} (${savedYear}) as a draft.`;

      setValidationSuccessNotice({
        category: resultRecord.category,
        eventYear: resultRecord.eventYear,
        title: resultRecord.title,
        published: resultRecord.published,
        message: validationSummary,
        timestamp: new Date().toLocaleTimeString(),
      });

      await fetchAllData();
      showToast(
        'success',
        `${resultRecord.title} (${catLabel}) saved with ${totalImages} image(s). ${
          resultRecord.published ? 'Published in the mobile app feed.' : 'Saved as a draft.'
        }`
      );

      // Clear input fields but preserve category so it DOES NOT default to CME!
      setEditingId(null);
      setRetainedImages([]);
      setPendingUploads([]);
      setFormCategory(savedCategory);
      try {
        localStorage.setItem('gha_last_category', savedCategory);
      } catch {}

      // Return immediately to the listing page as requested
      setActiveTab('history-listing');
    } catch (err: unknown) {
      console.error('[GHA-ADMIN-ERROR] Failed to save landing section:', err);
      const msg = err instanceof Error ? err.message : 'Failed to save landing section';
      showToast('error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleTogglePublish = async (section: LandingSectionRecord) => {
    if (!can('events.publish')) { showToast('error','You do not have publish permission.'); return; }
    const nextPublished = !section.published;
    try {
      await gatewayClient.togglePublishStatus(section.id, nextPublished);
      await fetchAllData();
      showToast(
        'success',
        `${section.category} (${section.eventYear}) "${section.title}" is now ${
          nextPublished
            ? 'PUBLISHED on Mobile Landing Page'
            : 'UNPUBLISHED (Removed from Mobile Landing Page)'
        }`
      );
      if (editingId === section.id) {
        setFormPublished(nextPublished);
      }
    } catch {
      showToast('error', 'Failed to toggle publish status via GHA Gateway');
    }
  };

  const handleDeleteSection = async (section: LandingSectionRecord) => {
    if (!can('events.delete')) { showToast('error','You do not have delete permission.'); return; }
    try {
      await gatewayClient.deleteLandingSection(section.id);
      if (editingId === section.id) {
        resetForm();
      }
      await fetchAllData();
      showToast(
        'success',
        `Deleted ${section.category} (${section.eventYear}) section from event.landing_sections`
      );
    } catch {
      showToast('error', 'Failed to delete section');
    }
  };

  const handleSwitchProfile = async (profile: GhaProfile) => {
    try {
      const res = await gatewayClient.switchProfile(profile);
      showToast('success', res.message);
      await fetchAllData();
    } catch {
      showToast('error', 'Failed to switch Spring Boot profile');
    }
  };

  const handleUpdateBlobBasePath = async (
    newPath: string,
    provider?: BlobProviderType
  ) => {
    await gatewayClient.updateBlobStoreBasePath(newPath, provider);
    await fetchAllData();
  };

  const configuredBasePath =
    gatewayConfig?.blobStoreBasePath || './local-gha-blobs/dev/landing-sections';

  const plannedBlobPaths: string[] = [
    ...retainedImages.map((img) => img.blobPath),
    ...pendingUploads.map((u) => {
      const safe = u.fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
      return `${configuredBasePath}/${formCategory.toLowerCase()}/<timestamp>_${safe}`;
    }),
  ];

  if (plannedBlobPaths.length === 0) {
    plannedBlobPaths.push(
      `${configuredBasePath}/${formCategory.toLowerCase()}/<timestamp>_${formCategory.toLowerCase()}_default_banner.jpg`
    );
  }

  const totalImagesInForm = retainedImages.length + pendingUploads.length;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Banner Provision for GHA Admin Area */}
      {showTopBanner && (
        <div className="bg-slate-900 text-white px-6 py-2 text-xs border-b border-slate-800">
          <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <span className="bg-emerald-500/20 text-emerald-400 font-mono text-[10px] font-bold px-2 py-0.5 rounded border border-emerald-500/30">
                GHA
              </span>
              <span className="font-semibold text-slate-200">
                GHA Admin Area
              </span>
              <span className="text-slate-400 hidden sm:inline">
                — Medical Conferences &amp; Mobile Landing Page Management
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowTopBanner(false)}
              className="text-slate-400 hover:text-white transition-colors cursor-pointer text-xs font-mono ml-4 shrink-0"
              title="Dismiss banner"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Strict 3-Zone Top Bar Contract */}
      <header className="flex items-center justify-between px-6 h-16 bg-white border-b border-slate-200 sticky top-0 z-30">
        {/* Zone 1: Single text element wordmark */}
        <div className="flex items-center gap-3">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('history-listing');
            }}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap hover:opacity-80 transition-opacity"
          >
            GHA Admin
          </a>
        </div>

        {/* Zone 2: Studio preview tabs (only visible inside Google AI Studio preview) */}
        {isStudio && (
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => setActiveTab('mobile-preview')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'mobile-preview'
                  ? 'text-slate-900 underline underline-offset-8 decoration-2'
                  : ''
              }`}
            >
              Full Mobile App
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('storage-db')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'storage-db'
                  ? 'text-slate-900 underline underline-offset-8 decoration-2'
                  : ''
              }`}
            >
              Local Storage &amp; DB
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('java-code')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'java-code'
                  ? 'text-slate-900 underline underline-offset-8 decoration-2'
                  : ''
              }`}
            >
              Profiles &amp; Java 17
            </button>
          </nav>
        )}

        {/* Zone 3: Primary action button */}
        <div className="flex items-center gap-2.5">
          {activeTab === 'history-listing' && can('events.create') && (
            <button
              type="button"
              onClick={() => {
                resetForm(formCategory);
                if (can('events.create')) setActiveTab('admin-manager');
                formContainerRef.current?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="px-4 py-2 text-xs font-bold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>Create Mobile Landing Page</span>
            </button>
          )}
        </div>
      </header>

      <nav aria-label="Main menu" className="sticky top-16 z-20 border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1440px] gap-1 overflow-x-auto px-6">
          {primaryMenus.filter(({tab}) => tab === 'customer-engagement' ? can('engagement.read') : tab === 'feedback' ? can('feedback.read') : tab === 'marketing' ? can('marketing.read') : can('events.read')).map(({ label, tab, icon: Icon }) => {
            const selected = activeTab === tab || (tab === 'history-listing' && activeTab === 'admin-manager');
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setActiveTab(tab)}
                aria-current={selected ? 'page' : undefined}
                className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-sm font-semibold transition-colors cursor-pointer ${
                  selected
                    ? 'border-emerald-600 text-emerald-800'
                    : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Mobile Viewport Navigation Strip (Studio Only) */}
      {isStudio && (
        <div className="flex md:hidden items-center gap-1 px-4 py-2 bg-white border-b border-slate-200 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('mobile-preview')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
              activeTab === 'mobile-preview'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Mobile App
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('storage-db')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
              activeTab === 'storage-db'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Storage &amp; DB
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('java-code')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer ${
              activeTab === 'java-code'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Profiles
          </button>
        </div>
      )}

      {/* Frozen / Sticky Top Navigation Bar for Admin Form */}
      {activeTab === 'admin-manager' && (
        <div className="sticky top-16 z-20 bg-slate-50/95 backdrop-blur-xs border-b border-slate-200 shadow-xs px-6 py-2.5">
          <div className="max-w-[1440px] mx-auto flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                setActiveTab('history-listing');
              }}
              className="px-4 py-2 text-xs font-black text-slate-900 bg-white border-2 border-slate-300 rounded-lg hover:bg-slate-100 hover:border-slate-400 transition-all inline-flex items-center gap-2 cursor-pointer shadow-xs"
            >
              <ArrowLeft className="w-4 h-4 stroke-[3] text-slate-900" />
              <span className="font-extrabold tracking-tight">Back to Landing Page</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Desktop Viewport (1440px Baseline Container) */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-8">


        {/* Floating Toast Notification (Persistent Viewport Presence · Never Hidden by Vertical Scroll) */}
        {feedbackBanner && createPortal(
          <div className="fixed inset-x-4 top-20 z-[100] mx-auto w-auto max-w-md animate-in slide-in-from-top-2 duration-300 drop-shadow-2xl sm:inset-x-auto sm:right-6 sm:mx-0 sm:w-full">
            <div
              className={`p-4 rounded-xl border-2 shadow-2xl flex items-start justify-between gap-3 backdrop-blur-md ${
                feedbackBanner.type === 'success'
                  ? 'bg-slate-900/95 text-white border-emerald-500'
                  : 'bg-red-950/95 text-white border-red-500'
              }`}
            >
              <div className="flex items-start gap-3">
                <span className={`p-1.5 rounded-lg shrink-0 mt-0.5 ${
                  feedbackBanner.type === 'success'
                    ? 'bg-emerald-500/20 text-emerald-400'
                    : 'bg-red-500/20 text-red-300'
                }`}>
                  {feedbackBanner.type === 'success'
                    ? <CheckCircle2 className="w-5 h-5 stroke-[2.5]" />
                    : <CircleAlert className="w-5 h-5 stroke-[2.5]" />}
                </span>
                <div>
                  <div className={`text-[11px] font-black font-mono uppercase tracking-wider ${
                    feedbackBanner.type === 'success' ? 'text-emerald-400' : 'text-red-300'
                  }`}>
                    {feedbackBanner.type === 'success' ? 'Success' : 'Action failed'}
                  </div>
                  <p className="text-xs font-semibold text-slate-100 mt-0.5 leading-snug">
                    {feedbackBanner.message}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setFeedbackBanner(null)}
                className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>,
          document.body
        )}

        {/* TAB 1: ADMIN FORM FOR CREATION / EDITING WITH LIVE RIGHT-SIDE PREVIEW */}
        {activeTab === 'admin-manager' && (can('events.create') || can('events.update')) && (
          <div className="space-y-6">
            {/* 2-Column Responsive Form & Live Preview: Form (Left 7 cols) & Card Preview (Right 5 cols) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left Column: Admin Form */}
              <div className="lg:col-span-7 space-y-6" ref={formContainerRef}>
                <section className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs">
                  <div className="flex items-center justify-between pb-4 mb-6 border-b border-slate-200">
                    <h2 className="text-lg font-bold text-slate-900">
                      {editingId
                        ? 'Edit Mobile Landing Page Section'
                        : 'Create Mobile Landing Page Section'}
                    </h2>
                    {editingId && (
                      <button
                        type="button"
                        onClick={() => resetForm()}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Cancel Edit</span>
                      </button>
                    )}
                  </div>

                  <form onSubmit={handleFormSubmit} className="space-y-6">
                    {/* Category Selection (CME, GSI, Course / AHS, Conference) */}
                    <div>
                      <label className="block text-xs font-semibold text-slate-800 mb-2">
                        1. Select Category / Vertical
                      </label>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {LANDING_CATEGORIES.map((cat) => {
                          const isSelected =
                            normalizeLandingCategory(formCategory) ===
                            normalizeLandingCategory(cat.code);
                          return (
                            <button
                              key={cat.code}
                              type="button"
                              onClick={() => setFormCategory(cat.code)}
                              className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-slate-900 text-white border-slate-900'
                                  : 'bg-slate-50 text-slate-800 border-slate-200 hover:border-slate-400'
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-bold tracking-tight">
                                  {cat.shortLabel}
                                </span>
                                <span
                                  className={`text-[10px] font-mono ${
                                    isSelected ? 'text-emerald-300' : 'text-slate-400'
                                  }`}
                                >
                                  {cat.code}
                                </span>
                              </div>
                              <p
                                className={`text-[10px] mt-1 line-clamp-1 ${
                                  isSelected ? 'text-slate-300' : 'text-slate-500'
                                }`}
                              >
                                {cat.fullName}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Event Year */}
                    <div className="grid grid-cols-1 gap-4">
                      <div className="max-w-xs">
                        <label
                          htmlFor="section-year-select"
                          className="block text-xs font-semibold text-slate-800 mb-1.5"
                        >
                          Event Year
                        </label>
                        <select
                          id="section-year-select"
                          value={formEventYear}
                          onChange={(e) => setFormEventYear(Number(e.target.value))}
                          className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-slate-900"
                        >
                          {[2027, 2026, 2025, 2024, 2023, 2022].map((yr) => (
                            <option key={yr} value={yr}>
                              {yr}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Multiple Image Upload + Paths */}
                    <div className="space-y-4 pt-1">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                        <label className="block text-xs font-semibold text-slate-800">
                          3. Landing Content Items (Image, Title, Description, Optional Link)
                        </label>
                        <span className="text-xs font-mono text-slate-500 tabular-nums">
                          {totalImagesInForm > 0
                            ? `${totalImagesInForm} image(s) attached`
                            : 'Upload at least one image to create content'}
                        </span>
                      </div>

                      <div
                        onClick={() => fileInputRef.current?.click()}
                        className="border border-dashed border-slate-300 hover:border-slate-900 bg-slate-50 rounded-lg p-4 cursor-pointer transition-colors flex items-center justify-between gap-4"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="p-2 bg-white border border-slate-200 rounded-lg shrink-0">
                            <Upload className="w-4 h-4 text-slate-700" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900">
                              Upload one or multiple images (JPG, PNG, WebP)
                            </p>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              Each image becomes its own vertical content card in the mobile app.
                            </p>
                          </div>
                        </div>
                        <span className="px-3 py-1.5 text-xs font-semibold bg-white border border-slate-300 rounded-md text-slate-800 shrink-0">
                          + Add Images
                        </span>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/*"
                          multiple
                          onChange={handleMultiImageFileSelect}
                          className="hidden"
                        />
                      </div>

                      {/* Multi-Image Thumbnail Strip */}
                      {(retainedImages.length > 0 || pendingUploads.length > 0) && (
                        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                          {retainedImages.map((img, idx) => (
                            <div
                              key={img.blobPath + idx}
                              className="border border-slate-200 rounded-lg overflow-hidden bg-white relative group"
                            >
                              <div className="aspect-video bg-slate-900">
                                <ResilientSectionImage
                                  src={img.previewUrl}
                                  alt={img.fileName}
                                  category={formCategory}
                                />
                              </div>
                              <button
                                type="button"
                                onClick={() => handleRemoveRetainedImage(img.blobPath)}
                                title="Remove image"
                                className="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/75 text-white hover:bg-red-600 transition-colors cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                              <div className="p-3 space-y-2">
                                <div className="text-slate-900 font-semibold truncate">
                                  #{idx + 1} {img.fileName}
                                </div>
                                <div className="text-emerald-700">Stored in Blob Store</div>
                                <label className="block text-[11px] font-medium text-slate-600">
                                  Title *
                                  <input
                                    type="text"
                                    required
                                    aria-label={`Title for ${img.fileName}`}
                                    value={img.title || ''}
                                    onChange={(e) => handleRetainedImageChange(img.blobPath, 'title', e.target.value)}
                                    placeholder="Content title"
                                    className="mt-1 w-full rounded border border-slate-200 px-2.5 py-2 text-xs text-slate-700"
                                  />
                                </label>
                                <label className="block text-[11px] font-medium text-slate-600">
                                  Description *
                                  <textarea
                                    required
                                    rows={3}
                                    aria-label={`Description for ${img.fileName}`}
                                    value={img.description || ''}
                                    onChange={(e) => handleRetainedImageChange(img.blobPath, 'description', e.target.value)}
                                    placeholder="Content description"
                                    className="mt-1 w-full rounded border border-slate-200 px-2.5 py-2 text-xs text-slate-700"
                                  />
                                </label>
                                <label className="block text-[11px] font-medium text-slate-600">
                                  Image link URL (optional)
                                  <input
                                    type="url"
                                    aria-label={`Optional redirect URL for ${img.fileName}`}
                                    value={img.url || ''}
                                    onChange={(e) => handleRetainedImageChange(img.blobPath, 'url', e.target.value)}
                                    placeholder="Optional link URL for this content"
                                    className="mt-1 w-full rounded border border-slate-200 px-2.5 py-2 text-xs text-slate-700"
                                  />
                                </label>
                              </div>
                            </div>
                          ))}

                          {pendingUploads.map((up, idx) => {
                            const orderNum = retainedImages.length + idx + 1;
                            return (
                              <div
                                key={up.id}
                                className="border border-slate-300 rounded-lg overflow-hidden bg-white relative group"
                              >
                                <div className="aspect-video bg-slate-900">
                                  <ResilientSectionImage
                                    src={up.previewUrl}
                                    alt={up.fileName}
                                    category={formCategory}
                                  />
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleRemovePendingUpload(up.id)}
                                  title="Remove upload"
                                  className="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/75 text-white hover:bg-red-600 transition-colors cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                                <div className="p-3 space-y-2">
                                  <div className="text-slate-900 font-semibold truncate">
                                    #{orderNum} {up.fileName}
                                  </div>
                                  <div className="text-amber-700">
                                    New ({(up.sizeBytes / 1024).toFixed(1)} KB)
                                  </div>
                                  <label className="block text-[11px] font-medium text-slate-600">
                                    Title *
                                    <input
                                      type="text"
                                      required
                                      aria-label={`Title for ${up.fileName}`}
                                      value={up.title}
                                      onChange={(e) => handlePendingImageChange(up.id, 'title', e.target.value)}
                                      placeholder="Content title"
                                      className="mt-1 w-full rounded border border-slate-200 px-2.5 py-2 text-xs text-slate-700"
                                    />
                                  </label>
                                  <label className="block text-[11px] font-medium text-slate-600">
                                    Description *
                                    <textarea
                                      required
                                      rows={3}
                                      aria-label={`Description for ${up.fileName}`}
                                      value={up.description}
                                      onChange={(e) => handlePendingImageChange(up.id, 'description', e.target.value)}
                                      placeholder="Content description"
                                      className="mt-1 w-full rounded border border-slate-200 px-2.5 py-2 text-xs text-slate-700"
                                    />
                                  </label>
                                  <label className="block text-[11px] font-medium text-slate-600">
                                    Image link URL (optional)
                                    <input
                                      type="url"
                                      aria-label={`Optional redirect URL for ${up.fileName}`}
                                      value={up.url}
                                      onChange={(e) => handlePendingImageChange(up.id, 'url', e.target.value)}
                                      placeholder="Optional link URL for this content"
                                      className="mt-1 w-full rounded border border-slate-200 px-2.5 py-2 text-xs text-slate-700"
                                    />
                                  </label>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Publish Control + Form Actions */}
                    <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                      <div className="flex items-center gap-3">
                        {can('events.publish') && (<button
                          type="button"
                          role="switch"
                          aria-checked={formPublished}
                          onClick={() => setFormPublished((prev) => !prev)}
                          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${
                            formPublished ? 'bg-emerald-600' : 'bg-slate-300'
                          }`}
                        >
                          <span
                            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200 ${
                              formPublished ? 'translate-x-5' : 'translate-x-0'
                            }`}
                          />
                        </button>)}
                        <span className="text-xs font-semibold text-slate-900">
                          {formPublished
                            ? 'Publish State: Active (Published to Mobile App)'
                            : 'Publish State: Inactive (Unpublished / Draft)'}
                        </span>
                      </div>

                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => resetForm()}
                          className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                        >
                          Reset
                        </button>
                        <button
                          type="submit"
                          disabled={submitting}
                          className="px-6 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 shadow-xs"
                        >
                          {submitting ? 'Saving...' : editingId ? 'Update Section' : 'Save Section'}
                        </button>
                      </div>
                    </div>
                  </form>
                </section>
              </div>

              {/* Right Column: PREVIEW ON RIGHT SIDE OF THE FORM (NOT BELOW) */}
              <div className="lg:col-span-5">
                <FormLiveCardPreview
                  category={formCategory}
                  eventYear={formEventYear}
                  published={formPublished}
                  retainedImages={retainedImages}
                  pendingUploads={pendingUploads}
                />
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: PRIMARY LANDING PAGE SECTIONS LISTING (DEFAULT PAGE) */}
        {activeTab === 'history-listing' && (
          <LandingRecordsListingPage
            onEditRecord={handleSelectSectionForEdit}
            onTogglePublish={handleTogglePublish}
            onDeleteRecord={handleDeleteSection}
            onCreateClick={() => {
              if (can('events.create')) setActiveTab('admin-manager');
            }}
            refreshTrigger={refreshTrigger}
            validationNotice={validationSuccessNotice}
            onClearValidationNotice={() => setValidationSuccessNotice(null)}
          />
        )}

        {activeTab === 'customer-engagement' && <CustomerEngagementPage />}
        {activeTab === 'feedback' && <FeedbackFormsPage />}
        {activeTab === 'marketing' && <EngagementPage key="marketing" kind="marketing" />}
        {activeTab in comingSoonPages && (() => {
          const page = comingSoonPages[activeTab as keyof typeof comingSoonPages];
          return (
            <section className="rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center shadow-sm">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                {activeTab === 'analytics' && <BarChart3 className="h-6 w-6" />}
                {activeTab === 'community' && <Users className="h-6 w-6" />}
              </div>
              <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">{page.title}</h1>
              <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-slate-600">{page.description}</p>
              <p className="mt-5 text-xs font-semibold uppercase tracking-wider text-slate-400">Coming soon</p>
            </section>
          );
        })()}

        {/* TAB 3: DEDICATED MOBILE APP LANDING PAGE VIEW */}
        {activeTab === 'mobile-preview' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-5">
              <MobileLandingPreview
                publishedSections={publishedSections}
                totalAdminCount={adminSections.length}
                loading={loading}
                onRefresh={fetchAllData}
                onSelectForEdit={handleSelectSectionForEdit}
              />
            </div>
            <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Mobile Landing Page Multi-Image &amp; Publish State
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  The Mobile App queries{' '}
                  <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">
                    GET /api/v1/events/landing-sections/published
                  </code>{' '}
                  through <strong>GHA Gateway</strong>. Only records with{' '}
                  <code className="font-mono text-xs">published: true</code> appear on the Mobile App Landing Page.
                </p>
              </div>

              <div className="border-t border-slate-200 pt-4">
                <h3 className="text-xs font-semibold text-slate-700 mb-1">
                  Landing Content History ({adminSections.length} Total in event.landing_sections)
                </h3>
                <p className="text-xs text-slate-500 mb-3">
                  Publish any number of records in each vertical. Use the content list to publish, unpublish, or restore records individually.
                </p>
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg max-h-[520px] overflow-y-auto">
                  {adminSections.map((sec) => (
                    <div
                      key={sec.id}
                      className="px-4 py-3 flex items-center justify-between gap-4 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-mono text-slate-500">
                          {sec.eventYear} · {sec.category === 'AHS' ? 'Course / AHS' : sec.category} ·{' '}
                          {sec.images?.length || 1} Image(s)
                        </div>
                        <div className="font-semibold text-slate-900 truncate">
                          {sec.title}
                        </div>
                      </div>
                      {can('events.publish') && (<button
                        type="button"
                        onClick={() => handleTogglePublish(sec)}
                        className={`px-3 py-1.5 font-semibold rounded-md shrink-0 cursor-pointer transition-colors ${
                          sec.published
                            ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                            : 'bg-slate-900 text-white hover:bg-slate-800'
                        }`}
                      >
                        {sec.published
                          ? 'Unpublish'
                          : 'Publish'}
                      </button>)}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: LOCAL STORAGE & MONGODB (event_db) INSPECTOR */}
        {activeTab === 'storage-db' && (
          <div className="space-y-6">
            <LiveSeaweedS3Tester
              refreshTrigger={refreshTrigger}
              onUploadSuccess={(msg) => {
                showToast('success', msg);
                fetchAllData();
              }}
            />
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h2 className="text-lg font-semibold text-slate-900">
                How Local Storage Works (Local File System vs. SeaweedFS Container)
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                  <div className="font-mono font-semibold text-slate-900">
                    Option A: Local Disk Folder (dev profile)
                  </div>
                  <p className="text-slate-600 leading-relaxed">
                    Set <code className="font-mono">SPRING_PROFILES_ACTIVE=dev</code> (or{' '}
                    <code className="font-mono">gha.blob-store.provider=local-fs</code>) and{' '}
                    <code className="font-mono">GHA_BLOB_STORE_PATH=/Users/you/gha-blobs</code>.{' '}
                    <code className="font-mono">LocalFileSystemBlobStorageAdapter</code> writes all uploaded images directly into that folder on your laptop/PC and saves the file paths in MongoDB (<code className="font-mono">event_db</code>).
                  </p>
                </div>

                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                  <div className="font-mono font-semibold text-slate-900">
                    Option B: Local Podman + SeaweedFS (qa/prod)
                  </div>
                  <p className="text-slate-600 leading-relaxed">
                    From the code workspace, run <code className="font-mono">podman-compose -f service/podman-compose.yml up -d --build</code>. Set{' '}
                    <code className="font-mono">SPRING_PROFILES_ACTIVE=qa</code> or <code className="font-mono">prod</code>.{' '}
                    <code className="font-mono">SeaweedFsBlobStorageAdapter</code> streams images to SeaweedFS Filer (<code className="font-mono">:8888</code>) backed by a persistent local Podman volume (<code className="font-mono">gha-seaweed-data</code>).
                  </p>
                </div>

                <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                  <div className="font-mono font-semibold text-slate-900">
                    Option C: Save Full Codebase Locally
                  </div>
                  <p className="text-slate-600 leading-relaxed">
                    Click the <strong>Download</strong> button in the top AI Studio toolbar (or sync to GitHub) to save the whole project, including <code className="font-mono">/service/</code>, <code className="font-mono">/ui/app/</code>, and the React Desktop app.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-white border border-slate-200 rounded-xl p-6">
                <div className="flex items-center gap-2.5 mb-3">
                  <Database className="w-5 h-5 text-slate-800" />
                  <h2 className="text-base font-semibold text-slate-900">
                    MongoDB Database: {gatewayConfig?.mongoDatabase || 'event'} (Collection: landing_sections)
                  </h2>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed mb-4">
                  Collection <code className="font-mono">landing_sections</code> stores the section description, category, <code className="font-mono">event_year</code>, publish state, <code className="font-mono">history[]</code>, and <code className="font-mono">images[]</code>.
                </p>
                <pre className="p-4 bg-slate-950 text-slate-100 rounded-lg text-xs font-mono overflow-x-auto max-h-[420px]">
                  <code>
                    {JSON.stringify(
                      adminSections.map((s) => ({
                        _id: s.id,
                        category: s.category,
                        event_year: s.eventYear,
                        title: s.title,
                        description: s.description,
                        url: s.url,
                        images: s.images?.map((i) => ({
                          blob_path: i.blobPath,
                          file_name: i.fileName,
                          size_bytes: i.sizeBytes,
                        })),
                        image_blob_path: s.imageBlobPath,
                        published: s.published,
                        created_at: s.createdAt,
                        updated_at: s.updatedAt,
                      })),
                      null,
                      2
                    )}
                  </code>
                </pre>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6">
                <div className="flex items-center gap-2.5 mb-3">
                  <HardDrive className="w-5 h-5 text-slate-800" />
                  <h2 className="text-base font-semibold text-slate-900">
                    Stored Multi-Image Blob Paths ({gatewayConfig?.blobProvider || 'local-fs'})
                  </h2>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed mb-4">
                  Active profile <code className="font-mono">{gatewayConfig?.activeProfile}</code> base path:{' '}
                  <span className="font-mono font-semibold text-slate-900">
                    {gatewayConfig?.blobStoreBasePath}
                  </span>
                </p>
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg max-h-[420px] overflow-y-auto">
                  {adminSections.map((s) => (
                    <div key={s.id} className="p-3.5 text-xs font-mono space-y-1.5">
                      <div className="flex items-center justify-between text-slate-500">
                        <span className="font-semibold text-slate-900">
                          [{s.eventYear} · {s.category}] {s.title}
                        </span>
                        <span>{s.images?.length || 1} image(s)</span>
                      </div>
                      {(s.images || []).map((img, i) => (
                        <div key={img.blobPath + i} className="text-emerald-800 break-all">
                          [{i + 1}] {img.blobPath} ({(img.sizeBytes / 1024).toFixed(1)} KB)
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: PROFILES (dev/qa/prod), DEBUG LOGS & JAVA 17 CODEBASE */}
        {activeTab === 'java-code' && (
          <JavaBackendInspector
            gatewayConfig={gatewayConfig}
            onSwitchProfile={handleSwitchProfile}
            onUpdateBlobBasePath={handleUpdateBlobBasePath}
          />
        )}
      </main>
    </div>
  );
}
