import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useTheme } from "../context/ThemeContext";
import { useAuth } from "../context/AuthContext";
import { useChatbot } from "../hooks/useApi";
import { Bot, Send, Loader2, ArrowLeft } from "lucide-react";

const Chatbot = () => {
  const { user } = useAuth();
  const { lowBandwidth } = useTheme();
  const { sendMessage, getHistory } = useChatbot();
  const navigate = useNavigate();
  const scrollRef = useRef(null);

  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [transform, setTransform] = useState("");
  const [expandedSize, setExpandedSize] = useState({
    width: Math.min(window.innerWidth * 0.80, 1600),
    height: Math.min(window.innerHeight * 0.90, 1200),
  });

  useEffect(() => {
    if (!user?.id) return;
    (async () => {
      try {
        const { chat_history } = await getHistory(user.id);
        setMessages(chat_history || []);
      } catch (err) {
        console.error("Error fetching chat history:", err);
      }
    })();
  }, [user?.id]);

  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!input.trim() || lowBandwidth || loading) return;

    const userMessage = input.trim();
    setInput("");
    setMessages((prev) => [
      ...prev,
      { sender: "user", message: userMessage, timestamp: new Date() },
    ]);

    setLoading(true);
    try {
      const response = await sendMessage(user.id, userMessage);
      setMessages((prev) => [
        ...prev,
        { sender: "bot", message: response.result, timestamp: new Date() },
      ]);
      setExpandedSize({
        width: Math.min(window.innerWidth * 0.80, 1600),
        height: Math.min(window.innerHeight * 0.90, 1200),
      });
    } catch (err) {
      console.error("Error sending message:", err);

      // 1) Try to grab detail from err.response.data.detail (if it exists)
      let userErrorMessage = err?.response?.data?.detail;

      // 2) If that failed, see if err.message contains a JSON payload we can parse
      if (!userErrorMessage && typeof err.message === "string") {
        const jsonStart = err.message.indexOf("{");
        if (jsonStart !== -1) {
          try {
            const parsed = JSON.parse(err.message.substring(jsonStart));
            if (parsed.detail) {
              // Strip leading "400: " or "404: " etc., if present
              userErrorMessage = parsed.detail.replace(/^\d+:\s*/, "");
            }
          } catch {
            // ignore JSON.parse errors
          }
        }
      }

      // 3) Fallback to err.message itself (no parsing possible)
      if (!userErrorMessage) {
        userErrorMessage =
          err.message || "An error occurred. Please try again.";
      }

      setMessages((prev) => [
        ...prev,
        {
          sender: "bot",
          message: userErrorMessage,
          timestamp: new Date(),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleBackToDashboard = () => {
    navigate("/student");
  };

  // Handle area hover for 3D effect
  const handleAreaHover = (index) => {
    if (isExpanded) return; // Disable 3D effect when expanded

    const transforms = [
      "rotateX(15deg) rotateY(-15deg)",
      "rotateX(15deg) rotateY(-7deg)",
      "rotateX(15deg) rotateY(0)",
      "rotateX(15deg) rotateY(7deg)",
      "rotateX(15deg) rotateY(15deg)",
      "rotateX(0) rotateY(-15deg)",
      "rotateX(0) rotateY(-7deg)",
      "rotateX(0) rotateY(0)",
      "rotateX(0) rotateY(7deg)",
      "rotateX(0) rotateY(15deg)",
      "rotateX(-15deg) rotateY(-15deg)",
      "rotateX(-15deg) rotateY(-7deg)",
      "rotateX(-15deg) rotateY(0)",
      "rotateX(-15deg) rotateY(7deg)",
      "rotateX(-15deg) rotateY(15deg)",
    ];

    if (index >= 0 && index < transforms.length) {
      setTransform(transforms[index]);
    }
  };

  const handleAreaLeave = () => {
    setTransform("");
  };

  // Calculate expanded dimensions
  const expandedWidth = expandedSize.width;
  const expandedHeight = expandedSize.height;

  const formatBotMessage = (text) => {
    if (!text) return null;

    const lines = text.split("\n");
    const elements = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      // Handle code blocks (```)
      if (line.trim().startsWith("```")) {
        const language = line.trim().substring(3).trim() || "text";
        const codeLines = [];
        i++; // Move to next line after opening ```

        // Collect code lines until closing ```
        while (i < lines.length && !lines[i].trim().startsWith("```")) {
          codeLines.push(lines[i]);
          i++;
        }

        // Add the code block element
        elements.push(
          <div key={elements.length} className="code-block-container mb-4">
            <div className="bg-gray-100 rounded-t-md px-3 py-2 text-sm text-gray-600 border-b">
              {language}
            </div>
            <pre className="bg-gray-900 text-green-400 p-4 rounded-b-md overflow-x-auto">
              <code>{codeLines.join("\n")}</code>
            </pre>
          </div>
        );
        i++; // Skip the closing ```
        continue;
      }

      // Handle empty lines
      if (!line.trim()) {
        elements.push(<br key={elements.length} />);
        i++;
        continue;
      }

      // Handle horizontal lines (---)
      if (line.trim() === "---") {
        elements.push(
          <hr key={elements.length} className="my-4 border-gray-300" />
        );
        i++;
        continue;
      }

      // Handle headers (### text)
      if (line.startsWith("###")) {
        elements.push(
          <h3 key={elements.length} className="text-lg font-semibold mb-2 mt-4">
            {formatInlineText(line.substring(3).trim())}
          </h3>
        );
        i++;
        continue;
      }

      // Handle headers (## text)
      if (line.startsWith("##")) {
        elements.push(
          <h2 key={elements.length} className="text-xl font-semibold mb-2 mt-4">
            {formatInlineText(line.substring(2).trim())}
          </h2>
        );
        i++;
        continue;
      }

      // Handle bullet points
      if (
        line.startsWith("- ") ||
        line.startsWith("* ") ||
        line.startsWith("• ")
      ) {
        elements.push(
          <div key={elements.length} className="flex items-start mb-1">
            <span className="mr-2 mt-1">•</span>
            <span>{formatInlineText(line.substring(2))}</span>
          </div>
        );
        i++;
        continue;
      }

      // Handle numbered lists
      const numberedMatch = line.match(/^(\d+)\.\s+(.*)/);
      if (numberedMatch) {
        elements.push(
          <div key={elements.length} className="flex items-start mb-1">
            <span className="mr-2 mt-1">{numberedMatch[1]}.</span>
            <span>{formatInlineText(numberedMatch[2])}</span>
          </div>
        );
        i++;
        continue;
      }

      // Regular paragraph
      elements.push(
        <div key={elements.length} className="mb-1">
          {formatInlineText(line)}
        </div>
      );
      i++;
    }

    return elements;
  };

  // Enhanced formatInlineText function with inline code, bold, italic, and link support
  const formatInlineText = (text) => {
    if (!text) return text;

    const segments = [];
    let currentIndex = 0;

    // Combined regex to match links, inline code, bold, and italic in order of precedence
    const combinedRegex = /(\[([^\]]+)\]\(([^)]+)\))|(`[^`]+`)|(\*\*[^*]+\*\*)|(\*[^*]+\*)/g;
    let match;

    while ((match = combinedRegex.exec(text)) !== null) {
      // Add text before the match
      if (match.index > currentIndex) {
        segments.push(text.substring(currentIndex, match.index));
      }

      if (match[1]) {
        // Markdown link [text](url)
        const linkText = match[2];
        const linkUrl = match[3];
        segments.push(
          <a
            key={`link-${match.index}`}
            href={linkUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-blue-600 hover:text-blue-800 underline"
          >
            {linkText}
          </a>
        );
      } else if (match[4]) {
        // Inline code (backticks)
        const codeContent = match[4].substring(1, match[4].length - 1);
        segments.push(
          <code
            key={`code-${match.index}`}
            className="bg-gray-100 px-1 py-0.5 rounded text-sm font-mono"
          >
            {codeContent}
          </code>
        );
      } else if (match[5]) {
        // Bold text (**)
        const boldContent = match[5].substring(2, match[5].length - 2);
        segments.push(
          <strong key={`bold-${match.index}`}>{boldContent}</strong>
        );
      } else if (match[6]) {
        // Italic text (*)
        const italicContent = match[6].substring(1, match[6].length - 1);
        segments.push(<em key={`italic-${match.index}`}>{italicContent}</em>);
      }

      currentIndex = match.index + match[0].length;
    }

    // Add remaining text after last match
    if (currentIndex < text.length) {
      segments.push(text.substring(currentIndex));
    }

    // Return segments whenever there's at least one match
    return segments.length ? segments : text;
  };

  return (
    <div className="min-h-screen bg-grey p-2 sm:p-4 flex items-center justify-center relative overflow-hidden">
      {/* Animated Background Areas */}
      <div className="absolute inset-0 grid grid-cols-5 grid-rows-3 pointer-events-none">
        {[...Array(15)].map((_, i) => (
          <div
            key={i}
            className="area transition-all duration-300 hover:bg-white/5"
            style={{ perspective: "1000px" }}
            onMouseEnter={() => handleAreaHover(i)}
            onMouseLeave={handleAreaLeave}
          />
        ))}
      </div>

      {/* Main Container */}
      <div className="fixed inset-1 sm:inset-2 lg:inset-4 flex items-center justify-center z-10">
        <style jsx>{`
          .container-ai-input {
            --perspective: 1000px;
            --translateY: 45px;
            position: relative;
            transform-style: preserve-3d;
            width: 100%;
            height: 100%;
            display: flex;
            align-items: center;
            justify-content: center;
          }

          .card {
            width: ${isExpanded ? "100%" : "14rem"};
            height: ${isExpanded ? "100%" : "14rem"};
            max-width: ${isExpanded ? expandedWidth + "px" : "14rem"};
            max-height: ${isExpanded ? expandedHeight + "px" : "14rem"};
            transform-style: preserve-3d;
            will-change: transform;
            transition: all 0.6s ease;
            border-radius: ${isExpanded ? "12px lg:16px xl:24px" : "3.5rem"};
            display: flex;
            align-items: center;
            justify-content: center;
            transform: ${isExpanded ? "translateZ(0px)" : `translateZ(50px) ${transform}`};
            position: relative;
            margin: auto;
          }

          @media (max-width: 768px) {
            .card {
              width: ${isExpanded ? "100vw" : "12rem"};
              height: ${isExpanded ? "100vh" : "12rem"};
              max-width: ${isExpanded ? "100vw" : "12rem"};
              max-height: ${isExpanded ? "100vh" : "12rem"};
              border-radius: ${isExpanded ? "0" : "3rem"};
              position: ${isExpanded ? "fixed" : "relative"};
              top: ${isExpanded ? "0" : "auto"};
              left: ${isExpanded ? "0" : "auto"};
              transform: ${isExpanded ? "none" : `translateZ(50px) ${transform}`};
              margin: ${isExpanded ? "0" : "auto"};
            }
          }

          .card:hover {
            box-shadow: 0 15px 50px rgba(0, 0, 60, 0.3),
              inset 0 0 15px rgba(255, 255, 255, 0.6);
          }

          .background-blur-balls {
            position: absolute;
            left: 50%;
            top: 50%;
            transform: translateX(-50%) translateY(-50%);
            width: 100%;
            height: 100%;
            z-index: -10;
            border-radius: ${isExpanded ? "12px lg:16px xl:24px" : "3.5rem"};
            transition: all 0.3s ease;
            background-color: rgba(255, 255, 255, 0.85);
            overflow: hidden;
          }

          @media (max-width: 768px) {
            .background-blur-balls {
              border-radius: ${isExpanded ? "0" : "3rem"};
            }
          }

          .balls {
            position: absolute;
            left: 50%;
            top: 50%;
            transform: translateX(-50%) translateY(-50%);
            animation: rotate-background-balls 10s linear infinite;
          }

          .ball {
            width: 6rem;
            height: 6rem;
            position: absolute;
            border-radius: 50%;
            filter: blur(30px);
          }

          .ball.violet {
            top: 0;
            left: 50%;
            transform: translateX(-50%);
            background-color: #9147ff;
          }

          .ball.green {
            bottom: 0;
            left: 50%;
            transform: translateX(-50%);
            background-color: #34d399;
          }

          .ball.rosa {
            top: 50%;
            left: 0;
            transform: translateY(-50%);
            background-color: #ec4899;
          }

          .ball.cyan {
            top: 50%;
            right: 0;
            transform: translateY(-50%);
            background-color: #05e0f5;
          }

          .content-card {
            width: 100%;
            height: 100%;
            display: flex;
            border-radius: ${isExpanded ? "12px lg:16px xl:24px" : "3.5rem"};
            transition: all 0.3s ease;
            overflow: hidden;
          }

          @media (max-width: 768px) {
            .content-card {
              border-radius: ${isExpanded ? "0" : "3rem"};
            }
          }

          .background-blur-card {
            width: 100%;
            height: 100%;
            backdrop-filter: blur(50px);
          }

          .eyes {
            position: absolute;
            left: 50%;
            bottom: 50%;
            transform: translateX(-50%);
            display: flex;
            align-items: center;
            justify-content: center;
            height: 60px;
            gap: 2.5rem;
            transition: all 0.3s ease;
            opacity: ${isExpanded ? 0 : 1};
          }

          @media (max-width: 640px) {
            .eyes {
              height: 48px;
              gap: 2rem;
            }
          }

          .eye {
            width: 30px;
            height: 60px;
            background-color: #fff;
            border-radius: 20px;
            animation: animate-eyes 10s infinite linear;
            transition: all 0.3s ease;
          }

          @media (max-width: 640px) {
            .eye {
              width: 24px;
              height: 48px;
              border-radius: 16px;
            }
          }

          .eyes.happy {
            display: ${isExpanded ? "none" : "flex"};
            color: #fff;
            gap: 0;
          }

          .eyes.happy svg {
            width: 72px;
          }

          @media (max-width: 640px) {
            .eyes.happy svg {
              width: 56px;
            }
          }

          .container-ai-chat {
            position: absolute;
            width: 100%;
            height: 100%;
            padding: 8px;
            opacity: ${isExpanded ? 1 : 0};
            pointer-events: ${isExpanded ? "auto" : "none"};
            visibility: ${isExpanded ? "visible" : "hidden"};
            z-index: ${isExpanded ? 99999 : 1};
          }

          @media (max-width: 768px) {
            .container-ai-chat {
              padding: 0;
            }
          }

          .chat {
            display: flex;
            flex-direction: column;
            border-radius: 20px;
            width: 100%;
            height: 100%;
            padding: 6px;
            overflow: hidden;
            background-color: #ffffff;
            box-shadow: 0 4px 20px rgba(0, 0, 0, 0.1);
          }

          @media (max-width: 768px) {
            .chat {
              border-radius: 0;
              padding: 0;
              box-shadow: none;
            }
          }

          .chat-header {
            padding: 1.25rem 1.5rem;
            border-bottom: 1px solid #e5e7eb;
            display: flex;
            align-items: center;
            justify-content: space-between;
            flex-shrink: 0;
            background: linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%);
          }

          @media (max-width: 640px) {
            .chat-header {
              padding: 1rem 1.25rem;
              flex-wrap: wrap;
              gap: 0.75rem;
            }
          }

          .chat-messages {
            flex: 1;
            overflow-y: auto;
            padding: 1.5rem 2rem;
            min-height: 0;
            background: #fafbfc;
            display: flex;
            flex-direction: column;
          }

          @media (max-width: 640px) {
            .chat-messages {
              padding: 1rem 1.25rem;
            }
          }

          .chat-input {
            padding: 1.25rem 1.5rem;
            border-top: 1px solid #e5e7eb;
            flex-shrink: 0;
            background: linear-gradient(135deg, #f8fafc 0%, #f1f5f9 100%);
          }

          @media (max-width: 640px) {
            .chat-input {
              padding: 1rem 1.25rem;
            }
          }

          .btn-submit {
            display: flex;
            padding: 2px;
            background-image: linear-gradient(
              to top,
              #ff4141,
              #9147ff,
              #3b82f6
            );
            border-radius: 10px;
            box-shadow: inset 0 6px 2px -4px rgba(255, 255, 255, 0.5);
            cursor: pointer;
            border: none;
            outline: none;
            opacity: 0.7;
            transition: all 0.15s ease;
            min-width: 20px;
            min-height: 20px;
          }

          .btn-submit i {
            width: 30px;
            height: 30px;
            background: rgba(0, 0, 0, 0.1);
            border-radius: 10px;
            backdrop-filter: blur(3px);
            color: #cfcfcf;
            display: flex;
            align-items: center;
            justify-content: center;
          }

          @media (max-width: 640px) {
            .btn-submit i {
              width: 36px;
              height: 36px;
            }
          }

          .btn-submit:hover {
            opacity: 1;
          }

          .btn-submit:hover svg {
            color: #f3f6fd;
          }

          .message-container {
            margin-bottom: 1.5rem;
            display: flex;
            flex-direction: column;
            align-items: flex-start;
          }

          @media (max-width: 640px) {
            .message-container {
              margin-bottom: 1.25rem;
            }
          }

          .user-message {
            background: linear-gradient(135deg, #4f46e5 0%, #7c3aed 100%);
            color: white;
            border-radius: 24px 24px 6px 24px;
            padding: 1.125rem 1.5rem;
            max-width: 80%;
            margin-left: auto;
            align-self: flex-end;
            font-size: 1rem;
            line-height: 1.6;
            box-shadow: 0 4px 12px rgba(79, 70, 229, 0.3);
          }

          @media (max-width: 640px) {
            .user-message {
              max-width: 85%;
              padding: 1rem 1.25rem;
              border-radius: 20px 20px 6px 20px;
              font-size: 0.95rem;
            }
          }

          .bot-message {
            background: linear-gradient(135deg, #ffffff 0%, #f8fafc 100%);
            color: #1f2937;
            border: 1px solid #e5e7eb;
            border-radius: 24px 24px 24px 6px;
            padding: 1.125rem 1.5rem;
            max-width: 80%;
            align-self: flex-start;
            font-size: 1rem;
            line-height: 1.7;
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05);
          }

          @media (max-width: 640px) {
            .bot-message {
              max-width: 85%;
              padding: 1rem 1.25rem;
              border-radius: 20px 20px 20px 6px;
              font-size: 0.95rem;
            }
          }

          .initial-hint {
            position: absolute;
            bottom: -2rem;
            left: 50%;
            transform: translateX(-50%);
            text-align: center;
            width: 100%;
            opacity: ${isExpanded ? 0 : 1};
            transition: opacity 0.3s ease;
          }

          @keyframes rotate-background-balls {
            from {
              transform: translateX(-50%) translateY(-50%) rotate(360deg);
            }
            to {
              transform: translateX(-50%) translateY(-50%) rotate(0);
            }
          }

          @keyframes animate-eyes {
            46% {
              height: 60px;
            }
            48% {
              height: 24px;
            }
            50% {
              height: 60px;
            }
            96% {
              height: 60px;
            }
            98% {
              height: 24px;
            }
            100% {
              height: 60px;
            }
          }

          @media (max-width: 640px) {
            @keyframes animate-eyes {
              46% {
                height: 48px;
              }
              48% {
                height: 20px;
              }
              50% {
                height: 48px;
              }
              96% {
                height: 48px;
              }
              98% {
                height: 20px;
              }
              100% {
                height: 48px;
              }
            }
          }
        `}</style>

        <div className="container-ai-input">
          <div
            className="card"
            onClick={() => !isExpanded && setIsExpanded(true)}
          >
            {/* Animated Background */}
            <div className="background-blur-balls">
              <div className="balls">
                <span className="ball rosa" />
                <span className="ball violet" />
                <span className="ball green" />
                <span className="ball cyan" />
              </div>
            </div>

            <div className="content-card">
              <div className="background-blur-card">
                {/* Eyes - shown when collapsed */}
                <div className="eyes">
                  <span className="eye" />
                  <span className="eye" />
                </div>
              </div>
            </div>

            {/* Chat Interface - shown when expanded */}
            <div className="container-ai-chat">
              <div className="chat">
                {/* Header */}
                <div className="chat-header">
                  <div className="flex items-center gap-3 sm:gap-4">
                    <Bot className="w-6 h-6 sm:w-7 sm:h-7 text-indigo-600" />
                    <h2 className="text-xl sm:text-2xl font-bold text-gray-800">
                      AI Security Assistant
                    </h2>
                  </div>
                  <div className="flex gap-2 sm:gap-3">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleBackToDashboard();
                      }}
                      className="flex items-center px-3 py-2 sm:px-4 sm:py-2.5 text-sm sm:text-base font-medium rounded-xl text-indigo-600 bg-indigo-100 hover:bg-indigo-200 transition-colors shadow-sm"
                    >
                      <ArrowLeft className="w-4 h-4 sm:w-5 sm:h-5 mr-2" />
                      <span className="hidden sm:inline">Dashboard</span>
                      <span className="sm:hidden">Back</span>
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsExpanded(false);
                      }}
                      className="px-3 py-2 sm:px-4 sm:py-2.5 text-sm sm:text-base font-medium rounded-xl text-gray-600 bg-gray-100 hover:bg-gray-200 transition-colors shadow-sm"
                    >
                      ×
                    </button>
                  </div>
                </div>

                {/* Messages */}
                <div className="chat-messages" ref={scrollRef}>
                  {messages.map((msg, i) => (
                    <div key={i} className="message-container">
                      <div
                        className={
                          msg.sender === "user" ? "user-message" : "bot-message"
                        }
                      >
                        {msg.sender === "bot" ? (
                          <div className="message-content">
                            {formatBotMessage(msg.message)}
                          </div>
                        ) : (
                          <p className="whitespace-pre-wrap">{msg.message}</p>
                        )}
                      </div>
                    </div>
                  ))}

                  {loading && (
                    <div className="message-container">
                      <div className="bot-message flex items-center gap-3 justify-center">
                        <Loader2 className="w-5 h-5 sm:w-6 sm:h-6 text-indigo-600 animate-spin" />
                        <span className="text-gray-600 text-base sm:text-lg font-medium">Thinking...</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Input Section */}
                <div className="chat-input">
                  <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-6">
                    {/* Input and Send */}
                    <div className="flex-1 flex gap-3 sm:gap-4 w-full">
                      <textarea
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        disabled={lowBandwidth || loading}
                        placeholder={
                          lowBandwidth
                            ? "Low bandwidth mode active"
                            : "Ask me Anything...✦˚"
                        }
                        className="flex-1 p-4 sm:p-5 border-2 border-gray-200 rounded-2xl sm:rounded-3xl resize-none bg-white text-gray-800 placeholder-gray-500 focus:outline-none focus:ring-3 focus:ring-indigo-500 focus:border-indigo-500 text-base sm:text-lg shadow-sm transition-all"
                        rows="1"
                        style={{ maxHeight: "140px" }}
                        onInput={(e) => {
                          e.target.style.height = "auto";
                          e.target.style.height = e.target.scrollHeight + "px";
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            handleSubmit(e);
                          }
                        }}
                      />
                      <button
                        onClick={handleSubmit}
                        disabled={lowBandwidth || loading || !input.trim()}
                        className="btn-submit shadow-lg hover:shadow-xl"
                        style={{ maxHeight: "50px", maxWidth: "60px" }}
                      >
                        <i>
                          <Send className="w-5 h-5 sm:w-6 sm:h-6" />
                        </i>
                      </button>
                    </div>

                    {/* Clear History Button */}
                    <button
                      type="button"
                      onClick={async (e) => {
                        e.stopPropagation();
                        // 1) Ask for confirmation first
                        if (
                          !window.confirm(
                            "⚠️ Are you sure? Your entire chat history will be permanently deleted."
                          )
                        ) {
                          return;
                        }

                        // 2) Proceed with clearing history
                        setLoading(true);
                        try {
                          const { result } = await sendMessage(
                            user.id,
                            "CLEAR_HISTORY"
                          );
                          // Append both the user's "CLEAR_HISTORY" and the bot's confirmation
                          setMessages((prev) => [
                            ...prev,
                            {
                              sender: "user",
                              message: "CLEAR_HISTORY",
                              timestamp: new Date(),
                            },
                            {
                              sender: "bot",
                              message: result,
                              timestamp: new Date(),
                            },
                          ]);
                        } catch (err) {
                          console.error("Error clearing history:", err);
                        } finally {
                          setLoading(false);
                        }
                      }}
                      className="flex items-center px-4 py-2.5 sm:px-5 sm:py-3 text-sm sm:text-base font-medium rounded-xl text-white bg-red-600 hover:bg-red-700 focus:outline-none focus:ring-3 focus:ring-red-500 transition-colors w-full sm:w-auto justify-center shadow-lg hover:shadow-xl"
                    >
                      <svg
                        className="w-4 h-4 sm:w-5 sm:h-5 mr-2"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                        xmlns="http://www.w3.org/2000/svg"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5-4h4m-4 0a1 1 0 00-1 1v1h6V4a1 1 0 00-1-1m-4 0h4"
                        />
                      </svg>
                      <span className="hidden sm:inline">Clear Chat History</span>
                      <span className="sm:hidden">Clear History</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Chatbot;