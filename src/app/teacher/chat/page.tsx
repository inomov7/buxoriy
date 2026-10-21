"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { 
  Send, 
  Search, 
  Users, 
  Video, 
  Loader2, 
  MessageSquare,
  Sparkles,
} from "lucide-react";
import { QuizResultsModal } from "@/components/chat/quiz-results-modal";
import { QuizChatCard, isQuizOrHomeworkMessage } from "@/components/chat/quiz-chat-card";
import { AttachImageButton, ChatAttachment } from "@/components/chat/chat-attachment";
import { useChatStream, useTypingSignal } from "@/lib/use-chat-stream";

interface ChatRoom {
  id: string;
  groupId: string;
  name: string;
  groupName: string;
  participantsCount: number;
  lastMessage: string;
  lastMessageTime: string;
}

interface MessageItem {
  id: string;
  chatRoomId: string;
  senderId: string;
  senderName: string;
  senderRole: string;
  isAdmin: boolean;
  isTeacher: boolean;
  content: string;
  type?: string;
  attachmentUrl?: string | null;
  audioDuration?: number | null;
  time: string;
  createdAt: string;
}

export default function TeacherChatPage() {
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [selectedRoom, setSelectedRoom] = useState<ChatRoom | null>(null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [inputMessage, setInputMessage] = useState("");
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  // Quiz results and group tests state
  const [groupHomeworks, setGroupHomeworks] = useState<any[]>([]);
  const [resultsModalOpen, setResultsModalOpen] = useState(false);
  const [inspectHomeworkId, setInspectHomeworkId] = useState<string | null>(null);
  const [inspectHomeworkTitle, setInspectHomeworkTitle] = useState("");

  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Real vaqt: yangi xabarlar va "yozmoqda..." (Server-Sent Events)
  const { live, typingName } = useChatStream<MessageItem>(
    selectedRoom ? `/api/v1/teacher/chats/${selectedRoom.id}/stream` : null,
    {
      onMessage: (m) => {
        setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
        setTimeout(scrollToBottom, 50);
      },
      // O'quvchi xabarini o'chirsa — bu yerda ham darhol yo'qoladi
      onDeleted: (id) => setMessages((prev) => prev.filter((x) => x.id !== id)),
      onResync: () => {
        if (selectedRoom) fetchMessages(selectedRoom.id);
      },
    }
  );
  const signalTyping = useTypingSignal(selectedRoom?.id ?? null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const fetchRooms = async () => {
    try {
      const res = await fetch("/api/v1/teacher/chats");
      if (res.ok) {
        const data = await res.json();
        setRooms(data);
        if (data.length > 0 && !selectedRoom) {
          setSelectedRoom(data[0]);
        }
      }
    } catch (err) {
      console.error("Fetch teacher chats error:", err);
    } finally {
      setLoadingRooms(false);
    }
  };

  const fetchMessages = async (roomId: string) => {
    setLoadingMessages(true);
    try {
      const res = await fetch(`/api/v1/teacher/chats/${roomId}/messages`);
      if (res.ok) {
        const data = await res.json();
        setMessages(data);
      }
    } catch (err) {
      console.error("Fetch teacher messages error:", err);
    } finally {
      setLoadingMessages(false);
      setTimeout(scrollToBottom, 100);
    }
  };

  useEffect(() => {
    fetchRooms();
  }, []);

  useEffect(() => {
    if (!selectedRoom) return;
    fetchMessages(selectedRoom.id);

  }, [selectedRoom?.id]);

  // Fetch homeworks & quizzes for selected group
  useEffect(() => {
    if (!selectedRoom?.groupId) {
      setGroupHomeworks([]);
      return;
    }

    fetch(`/api/v1/teacher/homework?groupId=${selectedRoom.groupId}`)
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (Array.isArray(data)) {
          setGroupHomeworks(data);
        }
      })
      .catch((err) => console.error("Fetch teacher group homeworks error:", err));
  }, [selectedRoom?.groupId]);

  const handleOpenResults = (homeworkId: string | null, title: string) => {
    setInspectHomeworkId(homeworkId);
    setInspectHomeworkTitle(title);
    setResultsModalOpen(true);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputMessage.trim() || !selectedRoom || isSending) return;

    const text = inputMessage.trim();
    setInputMessage("");
    setIsSending(true);

    try {
      const res = await fetch(`/api/v1/teacher/chats/${selectedRoom.id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: text }),
      });

      if (res.ok) {
        const newMsg = await res.json();
        setMessages((prev) => (prev.some((x) => x.id === newMsg.id) ? prev : [...prev, newMsg]));
        setTimeout(scrollToBottom, 50);
        fetchRooms();
      }
    } catch (err) {
      console.error("Teacher send error:", err);
    } finally {
      setIsSending(false);
    }
  };

  const sendAttachment = async (url: string) => {
    if (!selectedRoom) return;
    const res = await fetch(`/api/v1/teacher/chats/${selectedRoom.id}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ attachmentUrl: url }),
    });
    if (!res.ok) throw new Error("Rasmni yuborib bo'lmadi");
    const newMsg = await res.json();
    setMessages((prev) => (prev.some((x) => x.id === newMsg.id) ? prev : [...prev, newMsg]));
    setTimeout(scrollToBottom, 50);
    fetchRooms();
  };

  const filteredRooms = rooms.filter(
    (r) =>
      r.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      r.groupName.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[hsl(var(--foreground))]">
            Guruhlar Chati
          </h1>
          <p className="text-sm text-[hsl(var(--muted-foreground))]">
            O&apos;quvchilar va Markaz Ma&apos;muriyati (Admin) bilan real vaqtda muloqot
          </p>
        </div>

        {selectedRoom && (
          <Link
            href={`/teacher/live/${encodeURIComponent(selectedRoom.groupName)}`}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl gradient-primary text-white font-bold text-xs shadow-sm hover:opacity-95 transition-all cursor-pointer w-fit"
          >
            <Video className="w-4 h-4" />
            <span>{selectedRoom.groupName} Jonli Efirini Boshlash</span>
          </Link>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 h-[650px]">
        {/* Chat List */}
        <div className="p-4 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] space-y-3 flex flex-col">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[hsl(var(--muted-foreground))]" />
            <input
              type="text"
              placeholder="Guruh chatini qidirish..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full h-9 pl-9 pr-3 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-xs outline-none focus:ring-2 focus:ring-[hsl(var(--ring))]"
            />
          </div>

          <div className="space-y-2 flex-1 overflow-y-auto pr-1">
            {loadingRooms ? (
              <div className="flex items-center justify-center p-8">
                <Loader2 className="w-6 h-6 animate-spin text-primary" />
              </div>
            ) : filteredRooms.length === 0 ? (
              <p className="text-xs text-muted-foreground p-4 text-center">Guruhlar topilmadi</p>
            ) : (
              filteredRooms.map((room) => (
                <div
                  key={room.id}
                  onClick={() => setSelectedRoom(room)}
                  className={`p-3 rounded-xl border transition-all cursor-pointer ${
                    selectedRoom?.id === room.id
                      ? "border-blue-500 bg-blue-50/30 dark:bg-blue-950/30 shadow-sm"
                      : "border-[hsl(var(--border))] hover:bg-[hsl(var(--muted))]/50"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-[hsl(var(--foreground))] truncate">
                      {room.name}
                    </span>
                    <span className="text-[10px] text-[hsl(var(--muted-foreground))] font-mono">
                      {room.lastMessageTime}
                    </span>
                  </div>
                  <p className="text-[11px] text-[hsl(var(--muted-foreground))] truncate mt-1">
                    {room.lastMessage}
                  </p>
                  <div className="text-[10px] text-[hsl(var(--primary))] font-medium mt-1">
                    {room.participantsCount} ta ishtirokchi
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Chat Conversation Area */}
        <div className="lg:col-span-2 p-6 rounded-2xl bg-[hsl(var(--card))] border border-[hsl(var(--border))] flex flex-col justify-between">
          <div className="pb-4 border-b border-[hsl(var(--border))] flex items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-base text-[hsl(var(--foreground))]">
                {selectedRoom?.name || "Guruh chati"}
              </h3>
              <p className="text-xs text-[hsl(var(--muted-foreground))] mt-0.5 flex items-center gap-1.5">
                <span
                  className={`inline-block w-2 h-2 rounded-full ${live ? "bg-emerald-500" : "bg-amber-500"}`}
                  title={live ? "Real vaqtda ulangan" : "Ulanmoqda..."}
                />
                {typingName ? `${typingName} yozmoqda…` : "Xabarlar barcha ishtirokchilar va Adminga ko'rinadi"}
              </p>
            </div>
            {groupHomeworks.filter((h) => h.isQuiz).length > 0 && (
              <button
                onClick={() => {
                  const firstQuiz = groupHomeworks.find((h) => h.isQuiz);
                  if (firstQuiz) handleOpenResults(firstQuiz.id, firstQuiz.title);
                }}
                className="px-3 py-1 rounded-full text-xs font-bold bg-blue-500/10 text-blue-600 hover:bg-blue-500/20 border border-blue-500/20 flex items-center gap-1.5 transition-colors cursor-pointer"
                title="Guruhga biriktirilgan testlar va natijalar"
              >
                <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                <span>⚡ Guruh testlari ({groupHomeworks.filter((h) => h.isQuiz).length})</span>
              </button>
            )}
          </div>

          {/* Pinned Active Tests Bar */}
          {groupHomeworks.filter((h) => h.isQuiz).length > 0 && (
            <div className="py-2 px-3.5 my-2 rounded-xl bg-gradient-to-r from-blue-500/10 via-indigo-500/10 to-purple-500/10 border border-blue-500/25 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                      Guruhdagi Faol Test
                    </span>
                    <span className="text-[11px] text-[hsl(var(--muted-foreground))]">
                      • {groupHomeworks.find((h) => h.isQuiz)?.questionsCount} ta savol
                    </span>
                  </div>
                  <div className="text-xs font-bold text-[hsl(var(--foreground))] truncate">
                    {groupHomeworks.find((h) => h.isQuiz)?.title}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="hidden sm:block text-right">
                  <div className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                    {groupHomeworks.find((h) => h.isQuiz)?.submittedCount} / {groupHomeworks.find((h) => h.isQuiz)?.totalCount} topshirdi
                  </div>
                  <div className="text-[10px] text-[hsl(var(--muted-foreground))]">
                    Muddat: {groupHomeworks.find((h) => h.isQuiz)?.deadline}
                  </div>
                </div>

                <button
                  onClick={() => {
                    const q = groupHomeworks.find((h) => h.isQuiz);
                    if (q) handleOpenResults(q.id, q.title);
                  }}
                  className="px-3 py-1.5 rounded-lg gradient-primary text-white text-xs font-bold shadow-xs hover:opacity-95 transition-all cursor-pointer"
                >
                  Natijalar
                </button>
              </div>
            </div>
          )}

          <div className="flex-1 py-4 space-y-3 overflow-y-auto pr-1">
            {loadingMessages ? (
              <div className="flex items-center justify-center h-full">
                <Loader2 className="w-6 h-6 animate-spin text-primary" />
              </div>
            ) : messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full text-center p-8 space-y-2">
                <MessageSquare className="w-8 h-8 text-muted-foreground/50" />
                <p className="text-sm font-semibold text-[hsl(var(--foreground))]">Xabarlar mavjud emas</p>
                <p className="text-xs text-muted-foreground">Ushbu guruh chatida birinchi bo&apos;lib xabar yozing!</p>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col space-y-1 max-w-[85%] ${
                    msg.isTeacher ? "ml-auto items-end" : "items-start"
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    {msg.isAdmin ? (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800 shadow-xs">
                        👑 Markaz Ma&apos;muriyati (Admin)
                      </span>
                    ) : msg.isTeacher ? (
                      <span className="text-[11px] font-bold text-blue-600 dark:text-blue-400">
                        {msg.senderName} (Siz)
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold text-[hsl(var(--foreground))]">
                        {msg.senderName}
                      </span>
                    )}
                    <span className="text-[10px] text-[hsl(var(--muted-foreground))]">
                      {msg.time}
                    </span>
                  </div>

                  {isQuizOrHomeworkMessage(msg.content) ? (
                    <QuizChatCard
                      content={msg.content}
                      onOpenResults={handleOpenResults}
                      groupQuizzes={groupHomeworks}
                    />
                  ) : msg.attachmentUrl ? (
                    <ChatAttachment
                      type={msg.type}
                      url={msg.attachmentUrl}
                      mine={msg.isTeacher}
                      audioDuration={msg.audioDuration}
                    />
                  ) : (
                    <div
                      className={`p-3.5 rounded-2xl text-xs whitespace-pre-wrap ${
                        msg.isAdmin
                          ? "rounded-tl-sm bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 text-[hsl(var(--foreground))] font-medium shadow-xs"
                          : msg.isTeacher
                            ? "rounded-tr-sm bg-blue-600 text-white shadow-sm font-medium"
                            : "rounded-tl-sm bg-[hsl(var(--muted))] text-[hsl(var(--foreground))]"
                      }`}
                    >
                      {msg.content}
                    </div>
                  )}
                </div>
              ))
            )}
            <div ref={messagesEndRef} />
          </div>

          <form onSubmit={handleSend} className="pt-3 border-t border-[hsl(var(--border))] flex items-center gap-2">
            <AttachImageButton onUploaded={sendAttachment} disabled={!selectedRoom} />
            <input
              type="text"
              placeholder="Guruhga xabar yozish..."
              value={inputMessage}
              onChange={(e) => {
                setInputMessage(e.target.value);
                signalTyping();
              }}
              className="flex-1 h-11 px-4 rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--background))] text-xs sm:text-sm text-[hsl(var(--foreground))] placeholder:text-[hsl(var(--muted-foreground))] outline-none focus:ring-2 focus:ring-[hsl(var(--ring))]"
            />
            <button
              type="submit"
              disabled={!inputMessage.trim() || isSending}
              className="h-11 px-5 rounded-xl gradient-primary text-white text-xs font-bold flex items-center gap-2 hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer shadow-sm"
            >
              {isSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>Yuborish</span>
            </button>
          </form>
        </div>
      </div>

      {/* Quiz Results & Answers Breakdown Modal */}
      <QuizResultsModal
        isOpen={resultsModalOpen}
        onClose={() => setResultsModalOpen(false)}
        homeworkId={inspectHomeworkId}
        title={inspectHomeworkTitle}
      />
    </div>
  );
}
