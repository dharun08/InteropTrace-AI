import React, { useState, useMemo, useCallback } from 'react';
import ReactFlow, { 
  Background, 
  Controls, 
  Node, 
  Edge,
  MarkerType,
  ConnectionLineType
} from 'reactflow';
import 'reactflow/dist/style.css';
import { 
  Activity, 
  FileText, 
  Table as TableIcon, 
  BookOpen, 
  Share2, 
  AlertCircle,
  Play,
  Clipboard,
  Trash2,
  LogIn,
  LogOut,
  User as UserIcon,
  ShieldAlert
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { 
  signInWithPopup, 
  GoogleAuthProvider, 
  onAuthStateChanged, 
  signOut,
  User
} from 'firebase/auth';

import { detectMessageType, parseHL7v2 } from './lib/parser';
import { explainErrors, generateClinicalStory } from './lib/gemini';
import { getUsage, incrementUsage } from './lib/usage';
import { auth } from './firebase';
import { ParsedMessage, MessageType, HL7Segment, UsageInfo } from './types';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const SAMPLE_HL7 = `MSH|^~\\&|LABSYS|HOSPITAL|EMR|HOSPITAL|202601011200||ORM^O01|MSG001|P|2.3
PID|1||12345||Doe^John||19800101|M
OBR|1|||Blood Test
OBX|1|NM|Hemoglobin||13.5|g/dL`;

export default function App() {
  const [input, setInput] = useState('');
  const [parsed, setParsed] = useState<ParsedMessage | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<'raw' | 'table' | 'story' | 'graph' | 'errors'>('table');
  const [user, setUser] = useState<User | null>(null);
  const [usage, setUsage] = useState<UsageInfo | null>(null);
  const [showLimitModal, setShowLimitModal] = useState(false);

  React.useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      refreshUsage();
    });
    return () => unsubscribe();
  }, []);

  const refreshUsage = async () => {
    const u = await getUsage();
    setUsage(u);
  };

  const handleLogin = async () => {
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
    } catch (error) {
      console.error("Login error:", error);
    }
  };

  const handleLogout = async () => {
    await signOut(auth);
  };

  const handleParse = async () => {
    if (!input.trim()) return;
    
    // Check usage
    const currentUsage = await getUsage();
    if (!currentUsage.allowed) {
      setShowLimitModal(true);
      return;
    }

    setLoading(true);
    
    const type = detectMessageType(input);
    let result: ParsedMessage;

    if (type === 'HL7v2') {
      const { segments, errors } = parseHL7v2(input);
      result = { type, segments, errors };
    } else if (type === 'FHIR') {
      try {
        const fhirData = JSON.parse(input);
        result = { type, segments: [], fhirData, errors: [] };
      } catch {
        result = { type: 'UNKNOWN', segments: [], errors: [{ location: 'Global', message: 'Invalid JSON for FHIR', severity: 'error' }] };
      }
    } else {
      result = { type: 'UNKNOWN', segments: [], errors: [{ location: 'Global', message: 'Unknown message format', severity: 'error' }] };
    }

    // AI Enhancements
    const [explainedErrors, story] = await Promise.all([
      explainErrors(result.errors, input),
      generateClinicalStory(result)
    ]);

    setParsed({ ...result, errors: explainedErrors, clinicalStory: story });
    
    // Increment usage
    await incrementUsage();
    await refreshUsage();

    setLoading(false);
    if (result.errors.length > 0) setActiveTab('errors');
    else setActiveTab('table');
  };

  const clearInput = () => {
    setInput('');
    setParsed(null);
  };

  const loadSample = () => {
    setInput(SAMPLE_HL7);
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] text-[#1A1A1A] font-sans">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between sticky top-0 z-50">
        <div className="flex items-center gap-3">
          <div className="bg-emerald-600 p-2 rounded-lg">
            <Activity className="text-white w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">InteropTrace AI</h1>
            <div className="flex items-center gap-2">
              <p className="text-xs text-gray-500 font-medium uppercase tracking-wider">AI-powered debugging for HL7 and FHIR integrations.</p>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-4">
          {usage && (
            <div className="hidden md:flex flex-col items-end mr-2">
              <span className="text-[10px] font-bold text-gray-400 uppercase tracking-tighter">Daily Parses</span>
              <span className={cn(
                "text-sm font-mono font-bold",
                usage.remaining < 3 ? "text-red-500" : "text-emerald-600"
              )}>
                {usage.count} / {usage.limit}
              </span>
            </div>
          )}
          
          {user ? (
            <div className="flex items-center gap-3">
              <div className="flex flex-col items-end">
                <span className="text-xs font-bold text-gray-900">{user.displayName}</span>
                <button onClick={handleLogout} className="text-[10px] font-bold text-gray-400 hover:text-red-500 uppercase transition-colors">Sign Out</button>
              </div>
              {user.photoURL ? (
                <img src={user.photoURL} alt="" className="w-8 h-8 rounded-full border border-gray-200" referrerPolicy="no-referrer" />
              ) : (
                <div className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center border border-gray-200">
                  <UserIcon className="w-4 h-4 text-gray-400" />
                </div>
              )}
            </div>
          ) : (
            <button 
              onClick={handleLogin}
              className="flex items-center gap-2 px-4 py-2 bg-gray-900 text-white rounded-xl text-sm font-bold hover:bg-gray-800 transition-all active:scale-95"
            >
              <LogIn className="w-4 h-4" />
              Sign In
            </button>
          )}
          
          <div className="h-4 w-px bg-gray-200" />
          <button 
            onClick={loadSample}
            className="text-sm font-medium text-emerald-600 hover:text-emerald-700 transition-colors"
          >
            Load Sample
          </button>
        </div>
      </header>

      {/* Limit Modal */}
      <AnimatePresence>
        {showLimitModal && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white rounded-3xl shadow-2xl max-w-md w-full overflow-hidden"
            >
              <div className="bg-red-50 p-8 flex flex-col items-center text-center">
                <div className="bg-red-100 p-4 rounded-full mb-6">
                  <ShieldAlert className="w-12 h-12 text-red-600" />
                </div>
                <h3 className="text-2xl font-bold text-gray-900 mb-2">Daily Limit Reached</h3>
                <p className="text-gray-600 leading-relaxed">
                  {user 
                    ? "You've used all 50 parses for today. Your limit will reset at 00:00 UTC."
                    : "Anonymous users are limited to 10 parses per day. Sign in to unlock 50 parses!"}
                </p>
              </div>
              <div className="p-6 flex flex-col gap-3">
                {!user && (
                  <button 
                    onClick={() => { setShowLimitModal(false); handleLogin(); }}
                    className="w-full py-4 bg-emerald-600 text-white rounded-2xl font-bold hover:bg-emerald-700 transition-all shadow-lg shadow-emerald-600/20"
                  >
                    Sign In with Google
                  </button>
                )}
                <button 
                  onClick={() => setShowLimitModal(false)}
                  className="w-full py-4 bg-gray-100 text-gray-600 rounded-2xl font-bold hover:bg-gray-200 transition-all"
                >
                  Close
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <main className="max-w-[1600px] mx-auto p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Input Section */}
        <section className="lg:col-span-4 flex flex-col gap-4">
          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden flex flex-col h-[calc(100vh-160px)]">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between bg-gray-50/50">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-gray-400" />
                <span className="text-sm font-semibold text-gray-700">Message Input</span>
              </div>
              <div className="flex items-center gap-2">
                <button 
                  onClick={() => navigator.clipboard.readText().then(setInput)}
                  className="p-1.5 hover:bg-gray-200 rounded-md transition-colors text-gray-500"
                  title="Paste from clipboard"
                >
                  <Clipboard className="w-4 h-4" />
                </button>
                <button 
                  onClick={clearInput}
                  className="p-1.5 hover:bg-gray-200 rounded-md transition-colors text-gray-500"
                  title="Clear"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
            <textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Paste HL7 v2 pipe-delimited message or FHIR JSON here..."
              className="flex-1 p-5 text-sm font-mono bg-transparent focus:outline-none resize-none leading-relaxed"
            />
            <div className="p-4 bg-white border-t border-gray-100">
              <button
                onClick={handleParse}
                disabled={loading || !input.trim()}
                className={cn(
                  "w-full py-3 rounded-xl font-bold text-white transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20",
                  loading ? "bg-emerald-400 cursor-not-allowed" : "bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98]"
                )}
              >
                {loading ? (
                  <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                ) : (
                  <Play className="w-4 h-4 fill-current" />
                )}
                {loading ? 'Parsing Message...' : 'Parse Message'}
              </button>
            </div>
          </div>
        </section>

        {/* Results Section */}
        <section className="lg:col-span-8 flex flex-col gap-4">
          {!parsed ? (
            <div className="bg-white rounded-2xl border border-gray-200 border-dashed h-[calc(100vh-160px)] flex flex-col items-center justify-center text-center p-12">
              <div className="bg-gray-50 p-6 rounded-full mb-6">
                <Share2 className="w-12 h-12 text-gray-300" />
              </div>
              <h3 className="text-xl font-bold text-gray-900 mb-2">Ready to Explore</h3>
              <p className="text-gray-500 max-w-md">
                Paste a healthcare message on the left and click parse to see the structured data, clinical story, and workflow visualization.
              </p>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-gray-200 shadow-sm flex flex-col h-[calc(100vh-160px)] overflow-hidden">
              {/* Tabs */}
              <div className="flex border-b border-gray-100 bg-gray-50/50 px-2">
                <TabButton 
                  active={activeTab === 'table'} 
                  onClick={() => setActiveTab('table')} 
                  icon={<TableIcon className="w-4 h-4" />}
                  label="Structured Fields" 
                />
                <TabButton 
                  active={activeTab === 'story'} 
                  onClick={() => setActiveTab('story')} 
                  icon={<BookOpen className="w-4 h-4" />}
                  label="Clinical Story" 
                />
                <TabButton 
                  active={activeTab === 'graph'} 
                  onClick={() => setActiveTab('graph')} 
                  icon={<Share2 className="w-4 h-4" />}
                  label="Message Graph" 
                />
                <TabButton 
                  active={activeTab === 'raw'} 
                  onClick={() => setActiveTab('raw')} 
                  icon={<FileText className="w-4 h-4" />}
                  label="Raw Message" 
                />
                <TabButton 
                  active={activeTab === 'errors'} 
                  onClick={() => setActiveTab('errors')} 
                  icon={<AlertCircle className="w-4 h-4" />}
                  label="Errors" 
                  count={parsed.errors.length}
                  variant={parsed.errors.length > 0 ? 'danger' : 'default'}
                />
              </div>

              {/* Tab Content */}
              <div className="flex-1 overflow-auto">
                <AnimatePresence mode="wait">
                  {activeTab === 'table' && (
                    <motion.div
                      key="table"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      className="p-6"
                    >
                      {parsed.type === 'HL7v2' ? (
                        <div className="space-y-8">
                          {parsed.segments.map((seg, i) => (
                            <div key={i} className="rounded-xl border border-gray-100 overflow-hidden">
                              <div className="bg-gray-50 px-4 py-2 border-b border-gray-100 flex items-center justify-between">
                                <span className="text-xs font-bold text-emerald-700 uppercase tracking-widest">{seg.name} Segment</span>
                              </div>
                              <table className="w-full text-sm text-left">
                                <thead className="text-xs text-gray-400 uppercase bg-white border-b border-gray-50">
                                  <tr>
                                    <th className="px-4 py-3 font-medium w-16">Field</th>
                                    <th className="px-4 py-3 font-medium">Description</th>
                                    <th className="px-4 py-3 font-medium">Value</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-50">
                                  {seg.fields.map((field, j) => (
                                    <tr key={j} className="hover:bg-gray-50/50 transition-colors">
                                      <td className="px-4 py-3 font-mono text-gray-400">{seg.name}-{field.index}</td>
                                      <td className="px-4 py-3 font-medium text-gray-600">{field.name}</td>
                                      <td className="px-4 py-3 text-gray-900 break-all">{field.value || <span className="text-gray-300 italic">empty</span>}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <pre className="p-6 bg-gray-50 rounded-xl font-mono text-sm overflow-auto">
                          {JSON.stringify(parsed.fhirData, null, 2)}
                        </pre>
                      )}
                    </motion.div>
                  )}

                  {activeTab === 'story' && (
                    <motion.div
                      key="story"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      className="p-8 max-w-3xl mx-auto"
                    >
                      <div className="flex flex-col">
                        <div className="flex items-center gap-3 mb-8">
                          <div className="w-12 h-12 bg-emerald-50 rounded-2xl flex items-center justify-center">
                            <BookOpen className="w-6 h-6 text-emerald-600" />
                          </div>
                          <h2 className="text-2xl font-bold text-gray-900 m-0">Clinical Story</h2>
                        </div>
                        <div className="bg-white p-8 rounded-3xl border border-gray-100 shadow-sm leading-relaxed text-gray-700 whitespace-pre-wrap text-lg">
                          {parsed.clinicalStory}
                        </div>
                      </div>
                    </motion.div>
                  )}

                  {activeTab === 'graph' && (
                    <motion.div
                      key="graph"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="h-full w-full"
                    >
                      <MessageGraph parsed={parsed} />
                    </motion.div>
                  )}

                  {activeTab === 'raw' && (
                    <motion.div
                      key="raw"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      className="p-6 h-full"
                    >
                      <div className="bg-gray-900 rounded-2xl p-6 h-full overflow-auto font-mono text-sm leading-relaxed">
                        {input.split('\n').map((line, i) => (
                          <div key={i} className="flex gap-4 group">
                            <span className="text-gray-600 w-8 select-none text-right">{i + 1}</span>
                            <span className="text-emerald-400">
                              {line.split('|').map((part, j) => (
                                <span key={j}>
                                  {j === 0 ? <span className="text-pink-400 font-bold">{part}</span> : part}
                                  {j < line.split('|').length - 1 && <span className="text-gray-500 mx-px">|</span>}
                                </span>
                              ))}
                            </span>
                          </div>
                        ))}
                      </div>
                    </motion.div>
                  )}

                  {activeTab === 'errors' && (
                    <motion.div
                      key="errors"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      className="p-6 space-y-4"
                    >
                      {parsed.errors.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-20 text-center">
                          <div className="bg-emerald-50 p-4 rounded-full mb-4">
                            <Activity className="w-8 h-8 text-emerald-500" />
                          </div>
                          <h4 className="text-lg font-bold text-gray-900">No Errors Found</h4>
                          <p className="text-gray-500">This message passed the basic structural validation.</p>
                        </div>
                      ) : (
                        parsed.errors.map((err, i) => (
                          <div key={i} className="bg-red-50 border border-red-100 rounded-2xl p-6 flex gap-4">
                            <div className="bg-red-100 p-2 rounded-lg h-fit">
                              <AlertCircle className="w-5 h-5 text-red-600" />
                            </div>
                            <div className="flex-1">
                              <div className="flex items-center justify-between mb-2">
                                <span className="text-xs font-bold text-red-700 uppercase tracking-widest">{err.location}</span>
                                <span className="px-2 py-0.5 bg-red-200 text-red-800 text-[10px] font-bold rounded uppercase">{err.severity}</span>
                              </div>
                              <h4 className="text-red-900 font-bold mb-3">{err.message}</h4>
                              {err.explanation && (
                                <div className="bg-white/50 p-4 rounded-xl border border-red-100 text-sm text-red-800 leading-relaxed">
                                  <p className="font-semibold mb-1 flex items-center gap-1.5">
                                    <BookOpen className="w-3.5 h-3.5" />
                                    AI Explanation:
                                  </p>
                                  {err.explanation}
                                </div>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          )}
        </section>
      </main>

      {/* Footer */}
      <footer className="max-w-[1600px] mx-auto px-6 py-8 border-t border-gray-100 flex items-center justify-center">
        <p className="text-xs text-gray-400">
          Built by <a href="https://www.linkedin.com/in/dharunkumar08/" target="_blank" rel="noopener noreferrer" className="font-bold text-emerald-600 hover:underline">Dharun</a> with ❤️
        </p>
      </footer>
    </div>
  );
}

function TabButton({ 
  active, 
  onClick, 
  label, 
  icon, 
  count, 
  variant = 'default' 
}: { 
  active: boolean; 
  onClick: () => void; 
  label: string; 
  icon: React.ReactNode;
  count?: number;
  variant?: 'default' | 'danger';
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "px-5 py-4 flex items-center gap-2.5 text-sm font-semibold transition-all relative border-b-2",
        active 
          ? (variant === 'danger' ? "text-red-600 border-red-600" : "text-emerald-600 border-emerald-600") 
          : "text-gray-500 border-transparent hover:text-gray-700 hover:bg-gray-100/50"
      )}
    >
      {icon}
      {label}
      {count !== undefined && (
        <span className={cn(
          "px-1.5 py-0.5 rounded-md text-[10px] font-bold",
          active 
            ? (variant === 'danger' ? "bg-red-100 text-red-600" : "bg-emerald-100 text-emerald-600")
            : "bg-gray-200 text-gray-500"
        )}>
          {count}
        </span>
      )}
    </button>
  );
}

function MessageGraph({ parsed }: { parsed: ParsedMessage }) {
  const nodes: Node[] = useMemo(() => {
    const result: Node[] = [];
    let yOffset = 0;

    if (parsed.type === 'HL7v2') {
      const patientSeg = parsed.segments.find(s => s.name === 'PID');
      const patientName = patientSeg?.fields.find(f => f.index === 5)?.value || 'Unknown Patient';
      
      // Patient Node
      result.push({
        id: 'patient',
        data: { label: (
          <div className="px-4 py-2">
            <div className="text-[10px] uppercase font-bold text-emerald-600 mb-1">Patient</div>
            <div className="font-bold">{patientName}</div>
          </div>
        ) },
        position: { x: 250, y: 0 },
        className: 'bg-white border-2 border-emerald-600 rounded-xl shadow-xl w-48',
      });

      // Encounters (PV1)
      const encounterSegs = parsed.segments.filter(s => s.name === 'PV1');
      encounterSegs.forEach((pv1, i) => {
        const location = pv1.fields.find(f => f.index === 3)?.value || 'Unknown Location';
        result.push({
          id: `encounter-${i}`,
          data: { label: (
            <div className="px-4 py-2">
              <div className="text-[10px] uppercase font-bold text-amber-600 mb-1">Encounter</div>
              <div className="font-bold">{location}</div>
            </div>
          ) },
          position: { x: 250, y: 150 + (i * 100) },
          className: 'bg-white border-2 border-amber-600 rounded-xl shadow-xl w-48',
        });
      });

      // Orders
      const orderSegs = parsed.segments.filter(s => s.name === 'OBR');
      orderSegs.forEach((obr, i) => {
        const orderName = obr.fields.find(f => f.index === 4)?.value || 'Order';
        result.push({
          id: `order-${i}`,
          data: { label: (
            <div className="px-4 py-2">
              <div className="text-[10px] uppercase font-bold text-blue-600 mb-1">Order</div>
              <div className="font-bold">{orderName}</div>
            </div>
          ) },
          position: { x: 50, y: 150 + (i * 100) },
          className: 'bg-white border-2 border-blue-600 rounded-xl shadow-xl w-48',
        });
      });

      // Results
      const resultSegs = parsed.segments.filter(s => s.name === 'OBX');
      resultSegs.forEach((obx, i) => {
        const obsName = obx.fields.find(f => f.index === 3)?.value || 'Observation';
        const obsValue = obx.fields.find(f => f.index === 5)?.value || '';
        const obsUnits = obx.fields.find(f => f.index === 6)?.value || '';
        result.push({
          id: `result-${i}`,
          data: { label: (
            <div className="px-4 py-2">
              <div className="text-[10px] uppercase font-bold text-purple-600 mb-1">Result</div>
              <div className="font-bold">{obsName}</div>
              <div className="text-sm text-gray-500">{obsValue} {obsUnits}</div>
            </div>
          ) },
          position: { x: 450, y: 150 + (i * 100) },
          className: 'bg-white border-2 border-purple-600 rounded-xl shadow-xl w-48',
        });
      });
    }

    return result;
  }, [parsed]);

  const edges: Edge[] = useMemo(() => {
    const result: Edge[] = [];
    
    if (parsed.type === 'HL7v2') {
      const encounterSegs = parsed.segments.filter(s => s.name === 'PV1');
      encounterSegs.forEach((_, i) => {
        result.push({
          id: `e-p-e-${i}`,
          source: 'patient',
          target: `encounter-${i}`,
          animated: true,
          style: { stroke: '#D97706', strokeWidth: 2 },
          markerEnd: { type: MarkerType.ArrowClosed, color: '#D97706' },
        });
      });

      const orderSegs = parsed.segments.filter(s => s.name === 'OBR');
      orderSegs.forEach((_, i) => {
        result.push({
          id: `e-p-o-${i}`,
          source: 'patient',
          target: `order-${i}`,
          animated: true,
          style: { stroke: '#10B981', strokeWidth: 2 },
          markerEnd: { type: MarkerType.ArrowClosed, color: '#10B981' },
        });
      });

      const resultSegs = parsed.segments.filter(s => s.name === 'OBX');
      resultSegs.forEach((_, i) => {
        result.push({
          id: `e-p-r-${i}`,
          source: 'patient',
          target: `result-${i}`,
          animated: true,
          style: { stroke: '#10B981', strokeWidth: 2 },
          markerEnd: { type: MarkerType.ArrowClosed, color: '#10B981' },
        });
      });
    }

    return result;
  }, [parsed]);

  return (
    <ReactFlow
      nodes={nodes}
      edges={edges}
      fitView
      connectionLineType={ConnectionLineType.SmoothStep}
    >
      <Background color="#E2E8F0" gap={20} />
      <Controls />
    </ReactFlow>
  );
}
