import { useState, useEffect, useCallback, useRef } from "react";
import axios from "axios";
import {
  UploadCloud,
  FileText,
  MessageCircle,
  Loader2,
  Trash2,
  Send,
  User,
  Mail,
  Phone,
  Sliders,
  Search,
  ChevronLeft,
  ChevronRight,
  Terminal,
  CheckCircle2,
  XCircle,
  Sparkles,
  Info,
  Cpu,
  X,
  Eye,
  FileSpreadsheet
} from "lucide-react";
import ReactMarkdown from "react-markdown";

const API_BASE_URL = "http://localhost:5000";

function App() {
  // ================= STATES =================
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [pdfs, setPdfs] = useState([]);
  const [selectedPdf, setSelectedPdf] = useState(null);
  
  // Job settings
  const [jobDescription, setJobDescription] = useState("");
  const [atsThreshold, setAtsThreshold] = useState(70);

  // Bulk Upload loading
  const [uploadLoading, setUploadLoading] = useState(false);

  // Bulk Screening progress state
  const [isScreening, setIsScreening] = useState(false);
  const [screeningProgress, setScreeningProgress] = useState({
    active: false,
    currentIndex: 0,
    total: 0,
    successCount: 0,
    failCount: 0,
    logs: []
  });

  // Table filters & pagination
  const [searchQuery, setSearchQuery] = useState("");
  const [techFilter, setTechFilter] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Resume Chat state
  const [chatQuestion, setChatQuestion] = useState("");
  const [chatHistory, setChatHistory] = useState([]);
  const [chatLoading, setChatLoading] = useState(false);

  // UI status message
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const chatEndRef = useRef(null);

  // ================= LOAD PDFS =================
  const loadPdfs = useCallback(async () => {
    try {
      const response = await axios.get(`${API_BASE_URL}/pdfs`);
      setPdfs(response.data.pdfs || []);
    } catch (error) {
      console.error("Error fetching PDFs:", error);
      showError("Failed to fetch resumes from backend.");
    }
  }, []);

  useEffect(() => {
    loadPdfs();
  }, [loadPdfs]);

  // Scroll to bottom of chat when history changes
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatHistory]);

  // ================= NOTIFICATION HELPERS =================
  const showError = (msg) => {
    setErrorMessage(msg);
    setTimeout(() => setErrorMessage(""), 6000);
  };

  const showSuccess = (msg) => {
    setSuccessMessage(msg);
    setTimeout(() => setSuccessMessage(""), 5000);
  };

  // ================= FILE SELECTION =================
  const handleFileChange = (e) => {
    const selected = Array.from(e.target.files);
    const pdfOnly = selected.filter(file => file.type === "application/pdf");
    
    if (pdfOnly.length !== selected.length) {
      showError("Some skipped files: Only PDF format is supported.");
    }
    
    if (pdfOnly.length > 0) {
      setSelectedFiles(prev => [...prev, ...pdfOnly]);
    }
  };

  const removeSelectedFile = (indexToRemove) => {
    setSelectedFiles(prev => prev.filter((_, idx) => idx !== indexToRemove));
  };

  // ================= UPLOAD PDFS =================
  const uploadPdfs = async () => {
    if (selectedFiles.length === 0) return;

    try {
      setUploadLoading(true);
      setErrorMessage("");

      const formData = new FormData();
      selectedFiles.forEach(file => {
        formData.append("pdfs", file);
      });

      const response = await axios.post(`${API_BASE_URL}/upload-bulk`, formData, {
        headers: { "Content-Type": "multipart/form-data" }
      });

      showSuccess(`Successfully uploaded and parsed ${response.data.uploadedCount} resumes!`);
      setSelectedFiles([]);
      
      // Reset input element
      const fileInput = document.getElementById("pdfInput");
      if (fileInput) fileInput.value = "";
      
      await loadPdfs();
    } catch (error) {
      console.error(error);
      showError(error.response?.data?.error || "Bulk upload failed. Please try again.");
    } finally {
      setUploadLoading(false);
    }
  };

  // ================= BATCH SCREENING =================
  const startScreening = async () => {
    if (!jobDescription || jobDescription.trim() === "") {
      showError("Please enter a job description first.");
      return;
    }

    if (pdfs.length === 0) {
      showError("Please upload some PDF resumes to screen first.");
      return;
    }

    setIsScreening(true);
    setScreeningProgress({
      active: true,
      currentIndex: 0,
      total: pdfs.length,
      successCount: 0,
      failCount: 0,
      logs: ["Initializing ATS assessment engine...", `Target Job Description length: ${jobDescription.length} characters.`]
    });

    // Concurrency limit of 4 to stay within Groq rate limits (RPM/TPM)
    const concurrency = 4;
    let index = 0;
    const items = [...pdfs];

    const runWorker = async () => {
      while (index < items.length) {
        const currentIdx = index++;
        if (currentIdx >= items.length) break;
        const pdf = items[currentIdx];

        setScreeningProgress(prev => ({
          ...prev,
          logs: [`Processing [${currentIdx + 1}/${items.length}]: Analyzing ${pdf.name}...`, ...prev.logs].slice(0, 50)
        }));

        try {
          // POST to evaluate single pdf
          const response = await axios.post(`${API_BASE_URL}/pdfs/${pdf.id}/evaluate`, {
            jobDescription: jobDescription
          });
          
          const evalResult = response.data.evaluation;

          setScreeningProgress(prev => ({
            ...prev,
            successCount: prev.successCount + 1,
            currentIndex: prev.currentIndex + 1,
            logs: [
              `✅ Finished: ${evalResult.candidateName} matched with score of ${evalResult.atsScore}%`,
              ...prev.logs
            ].slice(0, 50)
          }));
        } catch (err) {
          console.error(`Error screening candidate ${pdf.name}:`, err);
          const errorMsg = err.response?.data?.error || err.message;
          setScreeningProgress(prev => ({
            ...prev,
            failCount: prev.failCount + 1,
            currentIndex: prev.currentIndex + 1,
            logs: [
              `❌ Failed screening ${pdf.name}: ${errorMsg}`,
              ...prev.logs
            ].slice(0, 50)
          }));
        }
      }
    };

    // Spin up parallel workers
    const workers = Array(Math.min(concurrency, items.length))
      .fill(null)
      .map(() => runWorker());

    await Promise.all(workers);

    // Refresh PDFs listing to reflect updated ATS scores and assessment details
    await loadPdfs();
    setIsScreening(false);
    setScreeningProgress(prev => ({
      ...prev,
      logs: ["🎉 Screening session finished!", ...prev.logs].slice(0, 50)
    }));
    showSuccess("Candidate screening completed successfully!");
  };

  // ================= DELETE PDF =================
  const deletePdf = async (pdfId) => {
    if (!window.confirm("Are you sure you want to delete this candidate?")) return;
    try {
      await axios.delete(`${API_BASE_URL}/pdfs/${pdfId}`);
      if (selectedPdf?.id === pdfId) {
        setSelectedPdf(null);
        setChatHistory([]);
      }
      showSuccess("Candidate record deleted.");
      await loadPdfs();
    } catch (error) {
      console.error(error);
      showError("Failed to delete candidate.");
    }
  };

  // ================= DETAILED VIEW & LOAD CHAT =================
  const openCandidateDrawer = async (pdf) => {
    setSelectedPdf(pdf);
    setChatHistory([]);
    setChatQuestion("");
    try {
      setChatLoading(true);
      const response = await axios.get(`${API_BASE_URL}/pdfs/${pdf.id}/chats`);
      setChatHistory(response.data.chats || []);
    } catch (error) {
      console.error("Error loading chat:", error);
    } finally {
      setChatLoading(false);
    }
  };

  // ================= CHAT RAG SYSTEM =================
  const sendChatQuestion = async () => {
    if (!chatQuestion.trim() || !selectedPdf || chatLoading) return;

    const userMsg = chatQuestion;
    setChatQuestion("");

    // Optimistically update chat history in UI
    const tempUserChat = {
      id: Date.now(),
      question: userMsg,
      answer: "Thinking...",
      createdAt: new Date().toLocaleString("en-IN"),
      loading: true
    };
    setChatHistory(prev => [...prev, tempUserChat]);

    try {
      setChatLoading(true);
      const response = await axios.post(`${API_BASE_URL}/ask`, {
        question: userMsg,
        pdfId: selectedPdf.id
      });

      // Update with final answer
      setChatHistory(prev => 
        prev.map(c => c.id === tempUserChat.id 
          ? { ...c, answer: response.data.answer, loading: false } 
          : c
        )
      );
    } catch (error) {
      console.error(error);
      setChatHistory(prev => 
        prev.map(c => c.id === tempUserChat.id 
          ? { ...c, answer: "Error: Failed to fetch answer from candidate resume assistant.", loading: false } 
          : c
        )
      );
    } finally {
      setChatLoading(false);
    }
  };

  // ================= FILTERS & PAGINATION =================
  // Filter candidates matching the dynamic score slider and search criteria
  const filteredCandidates = pdfs.filter(pdf => {
    const evaluation = pdf.evaluation;
    
    // Check score threshold (only show candidates evaluated with score >= atsThreshold)
    // If a PDF hasn't been evaluated yet, it is only displayed if threshold is 0, or we can hide it.
    // The user requested: "give me only those pdf as a return with a list those are matching only job description with ATS score greter than specified"
    if (!evaluation) return false;
    if (evaluation.atsScore < atsThreshold) return false;

    // Search query matching Name or Technologies
    const query = searchQuery.toLowerCase();
    if (query) {
      const nameMatch = evaluation.candidateName?.toLowerCase().includes(query) || false;
      const techMatch = evaluation.matchedTechnologies?.some(tech => tech.toLowerCase().includes(query)) || false;
      const fileMatch = pdf.name?.toLowerCase().includes(query) || false;
      if (!nameMatch && !techMatch && !fileMatch) return false;
    }

    // Explicit Technology filter
    const tech = techFilter.toLowerCase();
    if (tech) {
      const techMatch = evaluation.matchedTechnologies?.some(t => t.toLowerCase().includes(tech)) || false;
      if (!techMatch) return false;
    }

    return true;
  });

  // Calculate paginated subset
  const totalItems = filteredCandidates.length;
  const totalPages = Math.ceil(totalItems / pageSize) || 1;
  const paginatedCandidates = filteredCandidates.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  // Handle page resets on filter change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, techFilter, atsThreshold]);

  // Aggregate stats
  const totalResumesCount = pdfs.length;
  const screenedCount = pdfs.filter(p => p.evaluation !== null).length;
  const matchedCount = pdfs.filter(p => p.evaluation && p.evaluation.atsScore >= atsThreshold).length;

  return (
    <div className="flex h-screen w-full bg-slate-950 text-slate-100 font-sans overflow-hidden">
      
      {/* SIDEBAR & CONTROL PANEL */}
      <div className="w-[380px] min-w-[380px] bg-slate-900/60 border-r border-slate-800/80 flex flex-col p-5 overflow-y-auto backdrop-blur-xl">
        
        {/* Title Logo */}
        <div className="flex items-center gap-2 mb-6">
          <div className="p-2 bg-cyan-500/10 rounded-xl border border-cyan-500/20 text-cyan-400">
            <Cpu className="animate-pulse" size={24} />
          </div>
          <div>
            <h1 className="bg-gradient-to-r from-cyan-400 via-blue-500 to-indigo-500 bg-clip-text text-transparent font-extrabold text-xl tracking-wide">
              ATS AssessAI
            </h1>
            <p className="text-[10px] text-slate-500 uppercase tracking-widest font-semibold">
              Bulk Screening & Analysis
            </p>
          </div>
        </div>

        {/* Dynamic JD Config */}
        <div className="flex flex-col gap-4 mb-6">
          <div className="flex flex-col">
            <label className="text-xs font-semibold text-slate-400 mb-1 flex items-center justify-between">
              <span>JOB DESCRIPTION</span>
              <span className="text-[10px] text-slate-500">{jobDescription.length}/8,000 chars</span>
            </label>
            <textarea
              className="bg-slate-950/80 border border-slate-800 focus:border-cyan-500/50 rounded-xl px-3 py-2.5 text-xs text-slate-200 placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-cyan-500/30 transition-all duration-200 resize-none h-32"
              placeholder="Paste the target job description details, qualifications, and core technology requirements here..."
              value={jobDescription}
              onChange={(e) => setJobDescription(e.target.value.substring(0, 8000))}
              disabled={isScreening}
            />
          </div>

          <div className="flex flex-col p-3.5 bg-slate-950/60 border border-slate-800/50 rounded-2xl">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-400 flex items-center gap-1.5">
                <Sliders size={14} className="text-cyan-400" />
                MINIMUM ATS SCORE
              </span>
              <span className="text-sm font-bold bg-cyan-950/50 border border-cyan-800/30 text-cyan-400 px-2 py-0.5 rounded-lg">
                {atsThreshold}%
              </span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              className="w-full h-1 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
              value={atsThreshold}
              onChange={(e) => setAtsThreshold(parseInt(e.target.value))}
            />
            <span className="text-[10px] text-slate-500 mt-1">
              Hides candidates scoring below this percentage.
            </span>
          </div>
        </div>

        {/* File Drag-and-Drop Zone */}
        <div className="flex flex-col gap-3 mb-6">
          <label className="text-xs font-semibold text-slate-400">UPLOAD RESUMES (PDF)</label>
          <div className="relative border border-dashed border-slate-800 hover:border-cyan-500/50 rounded-2xl p-6 bg-slate-950/30 hover:bg-slate-950/60 text-center transition-all duration-300 group cursor-pointer">
            <input
              id="pdfInput"
              type="file"
              accept=".pdf"
              multiple
              onChange={handleFileChange}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              disabled={uploadLoading || isScreening}
            />
            <UploadCloud size={32} className="mx-auto text-slate-600 group-hover:text-cyan-400 transition-colors duration-300 mb-2" />
            <span className="text-xs font-medium text-slate-400 block mb-1">
              Drag & Drop Resumes
            </span>
            <span className="text-[10px] text-slate-600 block">
              Supports up to 75 PDF files at once
            </span>
          </div>

          {/* Selected File list */}
          {selectedFiles.length > 0 && (
            <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-3 flex flex-col gap-2 max-h-48 overflow-y-auto">
              <div className="flex items-center justify-between text-[11px] text-slate-400 font-bold border-b border-slate-900 pb-1.5 mb-1">
                <span>SELECTED ({selectedFiles.length})</span>
                <button 
                  onClick={() => setSelectedFiles([])}
                  className="text-red-400 hover:text-red-300 font-semibold"
                >
                  Clear All
                </button>
              </div>
              {selectedFiles.map((file, idx) => (
                <div key={idx} className="flex items-center justify-between text-xs bg-slate-900/60 p-2 rounded-xl border border-slate-800/40">
                  <div className="flex items-center gap-1.5 truncate max-w-[80%]">
                    <FileText size={12} className="text-cyan-500 flex-shrink-0" />
                    <span className="truncate text-slate-300">{file.name}</span>
                  </div>
                  <button 
                    onClick={() => removeSelectedFile(idx)}
                    className="text-slate-500 hover:text-red-400 transition-colors p-0.5"
                  >
                    <X size={12} />
                  </button>
                </div>
              ))}
              <button
                onClick={uploadPdfs}
                disabled={uploadLoading || isScreening}
                className="w-full mt-1.5 py-2.5 px-4 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white font-bold text-xs rounded-xl shadow-lg shadow-cyan-900/20 transition-all duration-200 flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {uploadLoading ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    Uploading & Parsing...
                  </>
                ) : (
                  <>
                    Upload & Extract ({selectedFiles.length} files)
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        {/* Real-time Progress Bar & Console Log */}
        {screeningProgress.active && (
          <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-4 flex flex-col gap-3 mt-auto">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-400 flex items-center gap-1.5">
                {isScreening ? (
                  <Loader2 size={12} className="animate-spin text-cyan-400" />
                ) : (
                  <CheckCircle2 size={12} className="text-emerald-400" />
                )}
                SCREENING PROCESS
              </span>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold text-cyan-400">
                  {Math.round((screeningProgress.currentIndex / screeningProgress.total) * 100)}%
                </span>
                {!isScreening && (
                  <button
                    onClick={() => setScreeningProgress(prev => ({ ...prev, active: false }))}
                    className="text-slate-500 hover:text-slate-350 p-0.5 rounded-lg border border-slate-800 hover:bg-slate-900 transition-colors cursor-pointer"
                    title="Dismiss logs"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            </div>
            
            {/* Progress bar */}
            <div className="w-full bg-slate-900 rounded-full h-2 overflow-hidden border border-slate-800">
              <div 
                className="bg-gradient-to-r from-cyan-500 to-blue-500 h-full rounded-full transition-all duration-300"
                style={{ width: `${(screeningProgress.currentIndex / screeningProgress.total) * 100}%` }}
              />
            </div>

            <div className="flex items-center justify-between text-[10px] text-slate-500 font-semibold uppercase tracking-wider">
              <span>PROCESSED: {screeningProgress.currentIndex}/{screeningProgress.total}</span>
              <span className="text-emerald-400">PASSED: {screeningProgress.successCount}</span>
              <span className="text-red-400">FAILED: {screeningProgress.failCount}</span>
            </div>

            {/* Live streaming console logs */}
            <div className="border border-slate-900 bg-black/50 p-2.5 rounded-xl text-[10px] font-mono text-cyan-500/80 h-28 overflow-y-auto flex flex-col-reverse gap-1 scrollbar-thin">
              {screeningProgress.logs.map((log, idx) => (
                <div key={idx} className="truncate">
                  {log.startsWith("❌") ? (
                    <span className="text-red-400">{log}</span>
                  ) : log.startsWith("✅") ? (
                    <span className="text-emerald-400">{log}</span>
                  ) : (
                    log
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* MAIN CONTENT DASHBOARD */}
      <div className="flex-1 flex flex-col overflow-hidden bg-slate-950">
        
        {/* TOP BAR */}
        <header className="h-[76px] border-b border-slate-900 bg-slate-900/30 px-8 flex items-center justify-between backdrop-blur-md">
          <div className="flex items-center gap-3">
            <h2 className="text-lg font-bold text-slate-100">
              Candidate Screening Dashboard
            </h2>
            {pdfs.length > 0 && (
              <span className="bg-slate-900 border border-slate-800 text-slate-400 text-xs px-2.5 py-1 rounded-full font-medium">
                {pdfs.length} resumes total
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            {/* Run Assessment Trigger */}
            <button
              onClick={startScreening}
              disabled={isScreening || pdfs.length === 0}
              className="py-2.5 px-5 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 disabled:from-slate-800 disabled:to-slate-800 text-white font-bold text-xs rounded-xl shadow-lg shadow-cyan-900/10 hover:shadow-cyan-900/25 transition-all duration-300 flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isScreening ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  Screening Resumes...
                </>
              ) : (
                <>
                  <Sparkles size={14} className="text-cyan-300" />
                  Start Batch Screening
                </>
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-8">
          
          {/* STATS OVERVIEW CARDS */}
          <div className="grid grid-cols-3 gap-6 mb-8">
            <div className="relative bg-slate-900/40 border border-slate-800/80 rounded-2xl p-5 flex items-center justify-between overflow-hidden shadow-lg">
              <div>
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total Resumes</span>
                <h3 className="text-3xl font-extrabold text-slate-100 mt-1">{totalResumesCount}</h3>
              </div>
              <div className="p-3.5 bg-slate-800/40 text-slate-400 rounded-xl border border-slate-800/50">
                <FileText size={22} />
              </div>
            </div>

            <div className="relative bg-slate-900/40 border border-slate-800/80 rounded-2xl p-5 flex items-center justify-between overflow-hidden shadow-lg">
              <div>
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Screened Candidates</span>
                <h3 className="text-3xl font-extrabold text-slate-100 mt-1">{screenedCount}</h3>
              </div>
              <div className="p-3.5 bg-slate-800/40 text-cyan-400 rounded-xl border border-cyan-950/20">
                <CheckCircle2 size={22} />
              </div>
            </div>

            <div className="relative bg-slate-900/40 border border-slate-800/80 rounded-2xl p-5 flex items-center justify-between overflow-hidden shadow-lg">
              <div>
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Matched (≥{atsThreshold}%)</span>
                <h3 className="text-3xl font-extrabold text-emerald-400 mt-1">{matchedCount}</h3>
              </div>
              <div className="p-3.5 bg-emerald-950/30 text-emerald-400 rounded-xl border border-emerald-950/20">
                <Sparkles size={22} className="animate-pulse" />
              </div>
            </div>
          </div>

          {/* STATUS NOTIFICATIONS */}
          {errorMessage && (
            <div className="mb-6 p-4 bg-red-950/30 border border-red-900/40 text-red-200 text-xs rounded-xl flex items-center gap-2.5 animate-slide-in">
              <XCircle size={16} className="text-red-400 flex-shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          {successMessage && (
            <div className="mb-6 p-4 bg-emerald-950/20 border border-emerald-900/30 text-emerald-200 text-xs rounded-xl flex items-center gap-2.5 animate-slide-in">
              <CheckCircle2 size={16} className="text-emerald-400 flex-shrink-0" />
              <span>{successMessage}</span>
            </div>
          )}

          {/* CANDIDATE DATA TABLE CARD */}
          <div className="bg-slate-900/30 border border-slate-850/80 rounded-2xl overflow-hidden shadow-xl">
            
            {/* Table Filters header */}
            <div className="p-5 border-b border-slate-900 bg-slate-900/20 flex flex-col md:flex-row gap-4 items-center justify-between">
              
              {/* Search Bar */}
              <div className="relative w-full md:w-80">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500" size={16} />
                <input
                  type="text"
                  placeholder="Search by candidate name or skill..."
                  className="w-full pl-10 pr-4 py-2 bg-slate-950/80 border border-slate-800 focus:border-cyan-500/50 rounded-xl text-xs text-slate-200 placeholder-slate-650 focus:outline-none focus:ring-1 focus:ring-cyan-500/30 transition-all duration-200"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>

              {/* Advanced Filter options */}
              <div className="flex items-center gap-3 w-full md:w-auto justify-end">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-slate-400">TECH:</span>
                  <input
                    type="text"
                    placeholder="e.g. React"
                    className="w-28 px-3 py-1.5 bg-slate-950/80 border border-slate-800 focus:border-cyan-500/50 rounded-xl text-xs text-slate-200 placeholder-slate-650 focus:outline-none"
                    value={techFilter}
                    onChange={(e) => setTechFilter(e.target.value)}
                  />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-slate-400">PAGE SIZE:</span>
                  <select
                    className="bg-slate-950 border border-slate-800 focus:border-cyan-500/50 rounded-xl text-xs text-slate-300 py-1.5 px-2.5 focus:outline-none"
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(parseInt(e.target.value));
                      setCurrentPage(1);
                    }}
                  >
                    <option value="5">5</option>
                    <option value="10">10</option>
                    <option value="20">20</option>
                    <option value="50">50</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Candidates Table Grid */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-900 text-slate-500 text-[10px] uppercase font-bold tracking-widest bg-slate-900/10">
                    <th className="py-4 px-6 min-w-[200px] w-[25%]">Candidate / File</th>
                    <th className="py-4 px-6 text-center min-w-[120px] w-[15%]">ATS Match Score</th>
                    <th className="py-4 px-6 min-w-[200px] w-[20%]">Contact details</th>
                    <th className="py-4 px-6 min-w-[280px] w-[27%]">Matched technology stack</th>
                    <th className="py-4 px-6 text-right min-w-[180px] w-[13%]">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-900 text-xs">
                  {paginatedCandidates.length === 0 ? (
                    <tr>
                      <td colSpan="5" className="py-12 text-center text-slate-500 font-medium">
                        {pdfs.length === 0 ? (
                          <div className="flex flex-col items-center gap-3">
                            <UploadCloud size={40} className="text-slate-700 animate-bounce" />
                            <span>No candidate resumes uploaded yet. Use the upload panel to get started.</span>
                          </div>
                        ) : screenedCount === 0 ? (
                          <div className="flex flex-col items-center gap-3">
                            <Sparkles size={36} className="text-cyan-500" />
                            <span>Resumes parsed. Click "Start Batch Screening" to calculate ATS scores.</span>
                          </div>
                        ) : (
                          <div className="flex flex-col items-center gap-2">
                            <Info size={32} className="text-slate-600" />
                            <span>No candidates match the selected filters or minimum ATS Score threshold ({atsThreshold}%).</span>
                          </div>
                        )}
                      </td>
                    </tr>
                  ) : (
                    paginatedCandidates.map((pdf) => {
                      const evaluation = pdf.evaluation;
                      const score = evaluation?.atsScore || 0;
                      
                      // Score coloring logic
                      const scoreColor = score >= 80 
                        ? "text-emerald-400 bg-emerald-950/30 border-emerald-900/40" 
                        : score >= 60 
                        ? "text-amber-400 bg-amber-950/30 border-amber-900/40" 
                        : "text-red-400 bg-red-950/30 border-red-900/40";

                      // Candidate Name initials for avatar
                      const nameParts = evaluation?.candidateName ? evaluation.candidateName.split(" ") : [];
                      const initials = nameParts.length >= 2 
                        ? (nameParts[0][0] + nameParts[1][0]).toUpperCase() 
                        : nameParts.length === 1 
                        ? nameParts[0].substring(0, 2).toUpperCase() 
                        : "??";

                      return (
                        <tr 
                          key={pdf.id} 
                          className="hover:bg-slate-900/20 group transition-all duration-150"
                        >
                          <td className="py-4 px-6 min-w-[200px]">
                            <div className="flex items-center gap-3">
                              {/* Virtual avatar */}
                              <div className="w-9 h-9 rounded-xl bg-slate-800 border border-slate-750 flex items-center justify-center font-bold text-cyan-400 text-xs shadow-inner">
                                {initials}
                              </div>
                              <div className="min-w-0">
                                <h4 className="font-semibold text-slate-200 group-hover:text-cyan-400 transition-colors">
                                  {evaluation?.candidateName || "Unknown Candidate"}
                                </h4>
                                <span className="text-[10px] text-slate-550 truncate block max-w-xs font-mono">
                                  {pdf.name}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className="py-4 px-6 text-center min-w-[120px]">
                            <div className="inline-flex items-center justify-center">
                              <span className={`px-3 py-1.5 border rounded-xl text-xs font-bold font-mono tracking-wider shadow-sm ${scoreColor}`}>
                                {score}%
                              </span>
                            </div>
                          </td>
                          <td className="py-4 px-6 min-w-[200px]">
                            <div className="flex flex-col gap-1 text-[11px] text-slate-400">
                              {evaluation?.email && evaluation.email !== "Not provided" ? (
                                <a href={`mailto:${evaluation.email}`} className="flex items-center gap-1.5 hover:text-cyan-400 truncate max-w-[200px]">
                                  <Mail size={12} className="text-slate-550 flex-shrink-0" />
                                  <span className="truncate">{evaluation.email}</span>
                                </a>
                              ) : (
                                <span className="text-slate-600 flex items-center gap-1.5">
                                  <Mail size={12} /> No Email
                                </span>
                              )}
                              {evaluation?.phone && evaluation.phone !== "Not provided" ? (
                                <a href={`tel:${evaluation.phone}`} className="flex items-center gap-1.5 hover:text-cyan-400">
                                  <Phone size={12} className="text-slate-550 flex-shrink-0" />
                                  <span>{evaluation.phone}</span>
                                </a>
                              ) : (
                                <span className="text-slate-600 flex items-center gap-1.5">
                                  <Phone size={12} /> No Phone
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-4 px-6 min-w-[280px]">
                            <div className="flex flex-wrap gap-1.5">
                              {evaluation?.matchedTechnologies && evaluation.matchedTechnologies.length > 0 ? (
                                <>
                                  {evaluation.matchedTechnologies.slice(0, 4).map((tech, idx) => (
                                    <span 
                                      key={idx} 
                                      className="px-2 py-0.5 bg-slate-950 border border-slate-800 text-slate-400 text-[10px] font-semibold rounded-lg"
                                    >
                                      {tech}
                                    </span>
                                  ))}
                                  {evaluation.matchedTechnologies.length > 4 && (
                                    <span 
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openCandidateDrawer(pdf);
                                      }}
                                      className="px-2 py-0.5 bg-cyan-950/30 border border-cyan-800/40 hover:border-cyan-700/60 text-cyan-400 hover:text-cyan-300 text-[10px] font-bold rounded-lg cursor-pointer hover:bg-cyan-900/40 transition-all"
                                      title="Click to view all matching skills"
                                    >
                                      +{evaluation.matchedTechnologies.length - 4} more
                                    </span>
                                  )}
                                </>
                              ) : (
                                <span className="text-slate-650 italic text-[11px]">No matching tech keywords</span>
                              )}
                            </div>
                          </td>
                          <td className="py-4 px-6 text-right min-w-[180px]">
                            <div className="flex items-center justify-end gap-2.5">
                              <button
                                onClick={() => openCandidateDrawer(pdf)}
                                className="px-3.5 py-1.5 bg-cyan-950/40 hover:bg-cyan-900/40 border border-cyan-800/30 hover:border-cyan-700/50 text-cyan-400 hover:text-cyan-300 font-bold text-xs rounded-xl shadow-sm transition-all duration-200 flex items-center gap-1.5 cursor-pointer"
                              >
                                <Eye size={13} />
                                View Details & Chat
                              </button>
                              <button
                                onClick={() => deletePdf(pdf.id)}
                                className="p-2 text-slate-600 hover:text-red-400 hover:bg-red-950/20 rounded-xl transition-all duration-200 cursor-pointer"
                                title="Remove candidate"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls Footer */}
            {totalItems > 0 && (
              <div className="py-4 px-6 border-t border-slate-900 bg-slate-900/10 flex items-center justify-between text-xs text-slate-500 font-medium">
                <div>
                  Showing <span className="text-slate-300">{(currentPage - 1) * pageSize + 1}</span> to <span className="text-slate-300">{Math.min(currentPage * pageSize, totalItems)}</span> of <span className="text-slate-300">{totalItems}</span> matching candidates
                </div>
                
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                    disabled={currentPage === 1}
                    className="p-2 border border-slate-800 rounded-xl hover:bg-slate-900 disabled:opacity-30 disabled:hover:bg-transparent text-slate-300 cursor-pointer disabled:cursor-not-allowed transition-colors"
                  >
                    <ChevronLeft size={14} />
                  </button>
                  
                  {Array.from({ length: totalPages }).map((_, i) => {
                    const pageNum = i + 1;
                    return (
                      <button
                        key={pageNum}
                        onClick={() => setCurrentPage(pageNum)}
                        className={`w-8 h-8 rounded-xl border flex items-center justify-center font-semibold font-mono transition-all duration-150 ${
                          currentPage === pageNum
                            ? "bg-gradient-to-r from-cyan-600 to-blue-600 border-cyan-500/30 text-white font-bold"
                            : "border-slate-800 hover:bg-slate-900 text-slate-400"
                        }`}
                      >
                        {pageNum}
                      </button>
                    );
                  })}

                  <button
                    onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                    disabled={currentPage === totalPages}
                    className="p-2 border border-slate-800 rounded-xl hover:bg-slate-900 disabled:opacity-30 disabled:hover:bg-transparent text-slate-300 cursor-pointer disabled:cursor-not-allowed transition-colors"
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>

      {/* CANDIDATE ASSESSMENT & RAG CHAT SLIDEOUT DRAWER */}
      {selectedPdf && (
        <>
          {/* Backdrop blur overlay */}
          <div 
            className="fixed inset-0 bg-black/60 backdrop-blur-xs z-40 transition-opacity duration-300"
            onClick={() => setSelectedPdf(null)}
          />

          <div className="fixed inset-y-0 right-0 w-[550px] bg-slate-900 border-l border-slate-800 shadow-2xl z-50 transform transition-transform duration-300 flex flex-col animate-slide-in">
            
            {/* Drawer Header */}
            <div className="p-5 border-b border-slate-800 bg-slate-950/40 flex items-start justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-100">
                  {selectedPdf.evaluation?.candidateName || "Unknown Candidate"}
                </h3>
                <p className="text-[11px] text-slate-500 truncate max-w-xs font-mono mt-0.5">
                  {selectedPdf.name}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className={`px-2.5 py-1 border rounded-lg text-xs font-extrabold font-mono ${
                  (selectedPdf.evaluation?.atsScore || 0) >= 80 
                    ? "text-emerald-400 bg-emerald-950/20 border-emerald-900/30" 
                    : (selectedPdf.evaluation?.atsScore || 0) >= 60 
                    ? "text-amber-400 bg-amber-950/20 border-amber-900/30" 
                    : "text-red-400 bg-red-950/20 border-red-900/30"
                }`}>
                  {selectedPdf.evaluation?.atsScore || 0}% Match
                </span>
                <button 
                  onClick={() => setSelectedPdf(null)}
                  className="p-1.5 hover:bg-slate-800 text-slate-400 hover:text-slate-200 rounded-lg transition-colors border border-slate-800"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            {/* Drawer Scrollable Content */}
            <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-5 scrollbar-thin">
              
              {/* Assessment summary */}
              <div className="bg-slate-950/50 border border-slate-850 p-4 rounded-xl">
                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-2.5 flex items-center gap-1.5">
                  <Sparkles size={13} className="text-cyan-400" />
                  RECRUITER ASSESSMENT
                </h4>
                <p className="text-slate-300 text-xs leading-relaxed">
                  {selectedPdf.evaluation?.assessmentSummary || "This candidate resume text has not been evaluated against a job description yet. Close this panel and click 'Start Batch Screening'."}
                </p>
              </div>

              {/* Technologies flex pills */}
              <div className="bg-slate-950/50 border border-slate-850 p-4 rounded-xl">
                <h4 className="text-xs font-bold text-slate-400 uppercase tracking-widest mb-2.5 flex items-center gap-1.5">
                  <Cpu size={13} className="text-cyan-400" />
                  MATCHED TECHNOLOGIES ({selectedPdf.evaluation?.matchedTechnologies?.length || 0})
                </h4>
                <div className="flex flex-wrap gap-2">
                  {selectedPdf.evaluation?.matchedTechnologies && selectedPdf.evaluation.matchedTechnologies.length > 0 ? (
                    selectedPdf.evaluation.matchedTechnologies.map((tech, idx) => (
                      <span 
                        key={idx} 
                        className="px-2.5 py-1 bg-slate-900 border border-slate-800 text-slate-300 text-[11px] font-medium rounded-lg"
                      >
                        {tech}
                      </span>
                    ))
                  ) : (
                    <span className="text-slate-600 italic text-xs">No technical keywords parsed.</span>
                  )}
                </div>
              </div>

              {/* Contact Info Detail */}
              <div className="grid grid-cols-2 gap-4">
                <div className="bg-slate-950/50 border border-slate-850 p-3 rounded-xl flex items-center gap-3">
                  <div className="p-2 bg-slate-900 rounded-lg text-slate-400">
                    <Mail size={14} />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] text-slate-500 uppercase tracking-wider block">EMAIL ADDRESS</span>
                    {selectedPdf.evaluation?.email && selectedPdf.evaluation.email !== "Not provided" ? (
                      <a href={`mailto:${selectedPdf.evaluation.email}`} className="text-xs text-slate-350 hover:text-cyan-400 font-semibold truncate block">
                        {selectedPdf.evaluation.email}
                      </a>
                    ) : (
                      <span className="text-xs text-slate-600 italic font-semibold">Not provided</span>
                    )}
                  </div>
                </div>

                <div className="bg-slate-950/50 border border-slate-850 p-3 rounded-xl flex items-center gap-3">
                  <div className="p-2 bg-slate-900 rounded-lg text-slate-400">
                    <Phone size={14} />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-500 uppercase tracking-wider block">PHONE CONTACT</span>
                    {selectedPdf.evaluation?.phone && selectedPdf.evaluation.phone !== "Not provided" ? (
                      <a href={`tel:${selectedPdf.evaluation.phone}`} className="text-xs text-slate-350 hover:text-cyan-400 font-semibold block">
                        {selectedPdf.evaluation.phone}
                      </a>
                    ) : (
                      <span className="text-xs text-slate-600 italic font-semibold">Not provided</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Candidate Chat assistant */}
              <div className="flex-1 border border-slate-800 bg-slate-950/60 rounded-xl flex flex-col overflow-hidden min-h-[300px]">
                
                {/* Chat Header */}
                <div className="p-3 border-b border-slate-800 bg-slate-900/30 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-350 flex items-center gap-1.5">
                    <MessageCircle size={13} className="text-cyan-400" />
                    CHAT WITH {selectedPdf.evaluation?.candidateName?.toUpperCase() || "CANDIDATE"}
                  </span>
                  <span className="text-[9px] text-slate-550 font-mono">RAG Assistant</span>
                </div>

                {/* Chat History Messages list */}
                <div className="flex-1 p-4 overflow-y-auto space-y-3.5 scrollbar-thin">
                  {chatHistory.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center text-slate-600 p-4 gap-2">
                      <MessageCircle size={36} className="opacity-30" />
                      <div>
                        <span className="text-xs font-bold text-slate-400 block mb-0.5">Ask anything about this candidate</span>
                        <span className="text-[10px] text-slate-550 block">e.g. "Does this candidate have GCP cloud certification?", "How many years of Java experience do they list?"</span>
                      </div>
                    </div>
                  ) : (
                    chatHistory.map((chat) => (
                      <div key={chat.id} className="flex flex-col gap-1.5 animate-slide-in">
                        {/* Question bubble */}
                        <div className="self-end bg-cyan-600/10 border border-cyan-900/35 px-3 py-2 rounded-2xl rounded-tr-none text-xs text-cyan-200 max-w-[85%] self-end">
                          <p className="font-semibold text-[10px] text-cyan-400/80 mb-0.5">Recruiter Question</p>
                          {chat.question}
                        </div>

                        {/* Answer bubble */}
                        <div className="self-start bg-slate-900 border border-slate-800/80 px-3.5 py-2.5 rounded-2xl rounded-tl-none text-xs text-slate-300 max-w-[85%] self-start leading-relaxed shadow-sm">
                          <p className="font-semibold text-[10px] text-slate-500 mb-1 flex items-center gap-1">
                            <Cpu size={10} className="text-cyan-400" /> Assessment Engine
                          </p>
                          {chat.loading ? (
                            <div className="flex items-center gap-1.5 text-slate-500 font-medium">
                              <Loader2 size={12} className="animate-spin text-cyan-500" />
                              <span>Scanning document text...</span>
                            </div>
                          ) : (
                            <div className="markdown-answer prose prose-invert max-w-none text-xs">
                              <ReactMarkdown>{chat.answer}</ReactMarkdown>
                            </div>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                  <div ref={chatEndRef} />
                </div>

                {/* Chat Input panel */}
                <div className="p-3 border-t border-slate-800 bg-slate-900/25 flex gap-2">
                  <input
                    type="text"
                    placeholder="Ask candidate-specific questions..."
                    className="flex-1 bg-slate-950 border border-slate-850 focus:border-cyan-500/50 rounded-xl px-3.5 py-2 text-xs text-slate-300 placeholder-slate-600 focus:outline-none"
                    value={chatQuestion}
                    onChange={(e) => setChatQuestion(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && sendChatQuestion()}
                    disabled={chatLoading}
                  />
                  <button
                    onClick={sendChatQuestion}
                    disabled={!chatQuestion.trim() || chatLoading}
                    className="p-2.5 bg-cyan-600 hover:bg-cyan-500 disabled:bg-slate-800 text-white rounded-xl shadow-md transition-colors"
                  >
                    <Send size={13} />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default App;