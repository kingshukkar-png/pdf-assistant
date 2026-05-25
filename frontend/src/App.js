import {
  useState,
  useEffect,
  useCallback,
} from "react";

import axios from "axios";

import {
  Upload,
  FileText,
  MessageCircle,
  Loader,
  Trash2,
  Clock,
  Send,
} from "lucide-react";

import ReactMarkdown from "react-markdown";

import "./App.css";

const API_BASE_URL =
  "http://localhost:5000";

function App() {
  // ================= STATES =================

  const [file, setFile] =
    useState(null);

  const [pdfs, setPdfs] =
    useState([]);

  const [selectedPdf,
    setSelectedPdf] =
    useState(null);

  const [question,
    setQuestion] =
    useState("");

  const [loading,
    setLoading] =
    useState(false);

  const [uploadLoading,
    setUploadLoading] =
    useState(false);

  const [error,
    setError] =
    useState("");

  const [chats,
    setChats] =
    useState([]);

  // ================= LOAD PDFS =================

  const loadPdfs =
    useCallback(async () => {
      try {
        const response =
          await axios.get(
            `${API_BASE_URL}/pdfs`
          );

        setPdfs(
          response.data.pdfs || []
        );
      } catch (error) {
        console.log(error);
      }
    }, []);

  useEffect(() => {
    loadPdfs();
  }, [loadPdfs]);

  // ================= LOAD CHATS =================

  const loadChats =
    async (pdfId) => {
      try {
        const response =
          await axios.get(
            `${API_BASE_URL}/pdfs/${pdfId}/chats`
          );

        setChats(
          response.data.chats || []
        );
      } catch (error) {
        console.log(error);
      }
    };

  // ================= FILE CHANGE =================

  const handleFileChange =
    (e) => {
      const selected =
        e.target.files[0];

      if (
        selected &&
        selected.type ===
        "application/pdf"
      ) {
        setFile(selected);
        setError("");
      } else {
        setError(
          "Please select PDF file"
        );
      }
    };

  // ================= UPLOAD PDF =================

  const uploadPdf =
    async () => {
      if (!file) return;

      try {
        setUploadLoading(true);

        const formData =
          new FormData();

        formData.append(
          "pdf",
          file
        );

        await axios.post(
          `${API_BASE_URL}/upload`,
          formData
        );

        setFile(null);

        document.getElementById(
          "pdfInput"
        ).value = "";

        await loadPdfs();
      } catch (error) {
        console.log(error);

        setError(
          "Upload failed"
        );
      } finally {
        setUploadLoading(false);
      }
    };

  // ================= SELECT PDF =================

  const selectPdf =
    async (pdf) => {
      setSelectedPdf(pdf);

      await loadChats(pdf.id);
    };

  // ================= ASK QUESTION =================

  const askQuestion =
    async () => {
      if (
        !question ||
        !selectedPdf
      ) {
        return;
      }

      try {
        setLoading(true);

        await axios.post(
          `${API_BASE_URL}/ask`,
          {
            question,
            pdfId:
              selectedPdf.id,
          }
        );

        setQuestion("");

        await loadChats(
          selectedPdf.id
        );
      } catch (error) {
        console.log(error);

        setError(
          "Failed to get answer"
        );
      } finally {
        setLoading(false);
      }
    };

  // ================= DELETE PDF =================

  const deletePdf =
    async (pdfId) => {
      try {
        await axios.delete(
          `${API_BASE_URL}/pdfs/${pdfId}`
        );

        if (
          selectedPdf?.id ===
          pdfId
        ) {
          setSelectedPdf(null);

          setChats([]);
        }

        await loadPdfs();
      } catch (error) {
        console.log(error);

        setError(
          "Delete failed"
        );
      }
    };

  // ================= UI =================

  return (
    <div className="app">
      {/* SIDEBAR */}

      <div className="sidebar">
        <div className="logo">
          📄 PDF Assistant
        </div>

        {/* Upload Section */}

        <div className="uploadBox">
          <label
            htmlFor="pdfInput"
            className="customFileUpload"
          >
            <Upload size={18} />

            <span>
              {file
                ? file.name
                : "Choose PDF"}
            </span>
          </label>

          <input
            id="pdfInput"
            type="file"
            accept=".pdf"
            onChange={
              handleFileChange
            }
            hidden
          />

          <button
            className="uploadBtn"
            onClick={uploadPdf}
          >
            {uploadLoading ? (
              <>
                <Loader className="spin" />
                Uploading...
              </>
            ) : (
              <>
                <Upload size={18} />
                Upload PDF
              </>
            )}
          </button>
        </div>

        {/* ERROR */}

        {error && (
          <div className="errorBox">
            {error}
          </div>
        )}

        {/* PDF LIST */}

        <div className="pdfList">
          <div className="sectionTitle">
            Uploaded PDFs
          </div>

          {pdfs.length ===
            0 ? (
            <div className="emptyPdf">
              No PDFs uploaded
            </div>
          ) : (
            pdfs.map((pdf) => (
              <div
                key={pdf.id}
                className={`pdfCard ${selectedPdf?.id ===
                  pdf.id
                  ? "activePdf"
                  : ""
                  }`}
              >
                <div
                  className="pdfContent"
                  onClick={() =>
                    selectPdf(
                      pdf
                    )
                  }
                >
                  <FileText
                    className="pdfIcon"
                    size={18}
                  />

                  <div className="pdfText">
                    <div className="pdfName">
                      {pdf.name}
                    </div>

                    <div className="pdfTime">
                      {pdf.uploadedAt}
                    </div>
                  </div>
                </div>

                <button
                  className="deleteBtn"
                  onClick={() =>
                    deletePdf(
                      pdf.id
                    )
                  }
                >
                  <Trash2
                    size={16}
                  />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* MAIN */}

      <div className="main">
        <div className="topBar">
          <h2>
            {selectedPdf
              ? selectedPdf.name
              : "Select PDF"}
          </h2>
        </div>

        {/* CHATS */}

        <div className="chatArea">
          {chats.length ===
            0 ? (
            <div className="emptyChat">
              <MessageCircle size={50} />

              <p>
                No chats yet
              </p>
            </div>
          ) : (
            chats.map((chat) => (
              <div
                key={chat.id}
                className="chatCard"
              >
                <div className="questionBox">
                  <strong>
                    Q:
                  </strong>{" "}
                  {
                    chat.question
                  }
                </div>

                <div className="answerBox">
                  <strong>A:</strong>

                  <div className="markdownAnswer">
                    <ReactMarkdown>
                      {chat.answer}
                    </ReactMarkdown>
                  </div>
                </div>

                <div className="chatTime">
                  <Clock
                    size={12}
                  />

                  {
                    chat.createdAt
                  }
                </div>
              </div>
            ))
          )}
        </div>

        {/* ASK BOX */}

        {selectedPdf && (
          <div className="askBox">
            <textarea
              placeholder="Ask question..."
              value={question}
              onChange={(e) =>
                setQuestion(
                  e.target
                    .value
                )
              }
            />

            <button
              onClick={
                askQuestion
              }
              disabled={loading}
            >
              {loading ? (
                <>
                  <Loader className="spin" />
                  Thinking...
                </>
              ) : (
                <>
                  <Send size={18} />
                  Ask
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default App;