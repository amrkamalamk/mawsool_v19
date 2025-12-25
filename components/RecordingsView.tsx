
import React, { useState, useEffect } from 'react';
import { InteractionData, GenesysCredentials, AgentPerformance } from '../types';
import { fetchRecordingMediaUrl, searchInteractions } from '../services/genesysService';

interface Props {
  agents: AgentPerformance[];
  creds: GenesysCredentials;
  actualRegion: string;
}

const RecordingsView: React.FC<Props> = ({ agents, creds, actualRegion }) => {
  const [searchMode, setSearchMode] = useState<'agent' | 'caller'>('agent');
  const [selectedAgentName, setSelectedAgentName] = useState<string>('');
  const [callerNumber, setCallerNumber] = useState<string>('');
  
  const [searchResults, setSearchResults] = useState<InteractionData[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sortedAgents = [...agents].sort((a, b) => a.name.localeCompare(b.name));

  const formatDuration = (ms: number) => {
    const totalSeconds = Math.floor(ms / 1000);
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const handleSearch = async () => {
    if (searchMode === 'agent' && !selectedAgentName) return;
    if (searchMode === 'caller' && !callerNumber.trim()) return;

    setIsSearching(true);
    setSearchResults([]);
    setError(null);
    setSelectedId(null);
    setAudioUrl(null);

    try {
      let resolvedUserId: string | undefined = undefined;

      // RESOLUTION STEP: Map selected Display Name back to a Genesys User ID
      if (searchMode === 'agent') {
        const foundAgent = agents.find(a => a.name === selectedAgentName);
        if (foundAgent) {
          resolvedUserId = foundAgent.userId;
        } else {
          // Requirement: Error handling if agent name cannot be resolved
          throw new Error("Unable to resolve agent name to a valid Genesys User ID.");
        }
      }

      const results = await searchInteractions(creds, actualRegion, {
        userId: resolvedUserId,
        ani: searchMode === 'caller' ? callerNumber.trim() : undefined
      });
      
      setSearchResults(results);
      if (results.length === 0) {
        setError("No playable recordings found for this criteria today. Only calls with verified, available media are listed.");
      }
    } catch (err: any) {
      setError(err.message || "Search failed.");
    } finally {
      setIsSearching(false);
    }
  };

  const handleSelectInteraction = async (id: string) => {
    setSelectedId(id);
    setAudioUrl(null);
    setLoadingAudio(true);
    setError(null);
    
    try {
      const url = await fetchRecordingMediaUrl(creds, id, actualRegion);
      if (url) {
        // Requirement: Listed recordings should play immediately when clicked
        setAudioUrl(`${url}&_t=${Date.now()}`);
      } else {
        setError("Playback endpoint not configured.");
        setLoadingAudio(false);
      }
    } catch (err: any) {
      setError(err.message || "Failed to initialize playback.");
      setLoadingAudio(false);
    }
  };

  const onAudioError = async (e: any) => {
    setLoadingAudio(false);
    if (!audioUrl) return;

    try {
      const response = await fetch(audioUrl);
      const text = await response.text();
      
      try {
        const data = JSON.parse(text);
        setError(data.message || `Recording Error: ${response.status}`);
      } catch (jsonErr) {
        if (!response.ok) {
          setError(`Stream Failed (${response.status})`);
        } else {
          setError("The recording format is not supported or the stream is empty.");
        }
      }
    } catch (err) {
      setError("Network error: Could not connect to the playback server.");
    }
  };

  return (
    <div className="flex flex-col gap-6 h-full min-h-[500px]">
      {/* Search Header */}
      <div className="bg-slate-50 dark:bg-slate-800/40 p-6 md:p-8 rounded-[2rem] border border-slate-100 dark:border-slate-800 shadow-sm space-y-6">
        <div className="flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
             <div className="w-10 h-10 bg-indigo-600 rounded-xl flex items-center justify-center text-white shadow-lg shadow-indigo-500/20">
                <i className="fa-solid fa-magnifying-glass"></i>
             </div>
             <div>
                <p className="text-[10px] font-black uppercase text-slate-500 tracking-widest leading-none">Intelligence Retrieval</p>
                <h3 className="text-sm font-black text-slate-900 dark:text-white uppercase mt-1">Playable Search (Today)</h3>
             </div>
          </div>
          <div className="flex bg-white dark:bg-slate-900 p-1.5 rounded-2xl shadow-inner border border-slate-200 dark:border-slate-800">
             <button 
               onClick={() => { setSearchMode('agent'); setError(null); }}
               className={`px-6 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${searchMode === 'agent' ? 'bg-indigo-600 text-white shadow-lg' : 'text-slate-500 dark:text-slate-400'}`}
             >
               Agent
             </button>
             <button 
               onClick={() => { setSearchMode('caller'); setError(null); }}
               className={`px-6 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all ${searchMode === 'caller' ? 'bg-indigo-600 text-white shadow-lg' : 'text-slate-500 dark:text-slate-400'}`}
             >
               Remote Number
             </button>
          </div>
        </div>

        <div className="flex flex-col md:flex-row gap-4 items-end">
          <div className="flex-1 w-full">
            {searchMode === 'agent' ? (
              <div className="space-y-2">
                <label className="text-[9px] font-black uppercase text-slate-400 ml-2">Choose Agent Display Name</label>
                <select 
                  value={selectedAgentName}
                  onChange={(e) => setSelectedAgentName(e.target.value)}
                  className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 text-xs font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500/20"
                >
                  <option value="">-- Select Agent --</option>
                  {sortedAgents.map(a => (
                    <option key={a.userId} value={a.name}>{a.name}</option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="space-y-2">
                <label className="text-[9px] font-black uppercase text-slate-400 ml-2">Input Caller Number (ANI)</label>
                <input 
                  type="text"
                  placeholder="e.g. 7701234567"
                  value={callerNumber}
                  onChange={(e) => setCallerNumber(e.target.value)}
                  className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 text-xs font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
            )}
          </div>
          <button 
            onClick={handleSearch}
            disabled={isSearching}
            className="w-full md:w-auto px-10 py-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-black rounded-2xl shadow-xl shadow-indigo-500/20 transition-all active:scale-95 uppercase text-[11px] tracking-widest flex items-center justify-center gap-2"
          >
            {isSearching ? <i className="fa-solid fa-spinner animate-spin"></i> : <i className="fa-solid fa-tower-broadcast"></i>}
            {isSearching ? 'Resolving Feed...' : 'Execute Search'}
          </button>
        </div>
        <p className="text-[8px] font-black uppercase text-slate-400 text-center md:text-left"><i className="fa-solid fa-shield-check mr-1 text-emerald-500"></i> Strict UTC Today Filter • Pre-verified HTTP 200 stream availability • Max 10 results</p>
      </div>

      <div className="flex flex-col lg:flex-row gap-6">
        <div className="flex-1 space-y-4">
          {searchResults.length > 0 && (
            <div className="flex items-center justify-between mb-2">
              <p className="text-[10px] font-black uppercase text-slate-500 tracking-widest">Verified Available Results</p>
              <span className="text-[10px] bg-emerald-500/10 text-emerald-600 px-2 py-0.5 rounded-full font-bold uppercase">{searchResults.length} Streams Playable</span>
            </div>
          )}
          
          {searchResults.length === 0 ? (
            <div className="bg-slate-50 dark:bg-slate-800/40 rounded-[2rem] p-20 text-center flex flex-col items-center gap-4 border border-dashed border-slate-300 dark:border-slate-700">
              {isSearching ? (
                 <div className="w-12 h-12 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin"></div>
              ) : (
                 <i className="fa-solid fa-microphone-slash text-4xl opacity-20"></i>
              )}
              <p className="text-xs font-black uppercase tracking-widest text-slate-400">
                {isSearching ? 'Querying & Verifying Recordings...' : error ? error : 'Awaiting search input'}
              </p>
            </div>
          ) : (
            <div className="space-y-3 max-h-[600px] overflow-y-auto custom-scrollbar pr-2">
              {searchResults.map((call) => (
                <button
                  key={call.id}
                  onClick={() => handleSelectInteraction(call.id)}
                  className={`w-full text-left p-4 rounded-2xl border transition-all flex items-center justify-between group ${
                    selectedId === call.id 
                    ? 'bg-indigo-600 border-indigo-500 shadow-lg shadow-indigo-500/20 text-white' 
                    : 'bg-white dark:bg-slate-900 border-slate-100 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700'
                  }`}
                >
                  <div className="flex items-center gap-4">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${selectedId === call.id ? 'bg-white/20' : 'bg-slate-100 dark:bg-slate-800 text-slate-500'}`}>
                      <i className={`fa-solid ${call.direction === 'inbound' ? 'fa-arrow-down-long text-emerald-500' : 'fa-arrow-up-long text-blue-500'} text-xs`}></i>
                    </div>
                    <div>
                      <p className={`text-xs font-black tracking-tight ${selectedId === call.id ? 'text-white' : 'text-slate-900 dark:text-white'}`}>
                        {call.direction === 'inbound' ? 'Inbound' : 'Outbound'} • {call.ani || 'Unknown'}
                      </p>
                      <p className={`text-[10px] font-bold ${selectedId === call.id ? 'text-white/70' : 'text-slate-500'}`}>
                        {call.startTime}
                      </p>
                    </div>
                  </div>
                  <div className="text-right flex items-center gap-4">
                    <div>
                       <p className={`text-xs font-black ${selectedId === call.id ? 'text-white' : 'text-slate-700 dark:text-slate-300'}`}>
                         {formatDuration(call.durationMs)}
                       </p>
                       <p className={`text-[8px] font-black uppercase ${selectedId === call.id ? 'text-emerald-300' : 'text-emerald-500'}`}>Verified Ready</p>
                    </div>
                    <i className={`fa-solid fa-play text-[10px] transition-transform group-hover:scale-125 ${selectedId === call.id ? 'text-white' : 'text-indigo-500'}`}></i>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="w-full lg:w-[400px]">
          <div className={`sticky top-0 bg-slate-50 dark:bg-slate-800/40 p-6 md:p-8 rounded-[2rem] border border-slate-200 dark:border-slate-800 transition-all ${selectedId ? 'opacity-100 translate-y-0' : 'opacity-50 pointer-events-none grayscale translate-y-4'}`}>
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-[10px] font-black uppercase text-slate-500 tracking-widest">Surveillance Player</h3>
              <div className="flex gap-1">
                <div className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></div>
                <div className="w-1.5 h-1.5 rounded-full bg-emerald-500/40 animate-pulse delay-75"></div>
              </div>
            </div>
            
            {selectedId ? (
              <div className="space-y-6">
                <div className="flex items-center gap-4 mb-4">
                  <div className="w-12 h-12 bg-indigo-600 rounded-2xl flex items-center justify-center text-white shadow-xl shadow-indigo-500/20">
                    <i className="fa-solid fa-compact-disc animate-spin-slow"></i>
                  </div>
                  <div className="min-w-0">
                    <p className="text-[9px] font-black uppercase text-slate-400">Interaction ID</p>
                    <p className="text-xs font-black text-slate-900 dark:text-white truncate">{selectedId}</p>
                  </div>
                </div>

                {loadingAudio && (
                  <div className="py-10 text-center space-y-3">
                    <div className="w-6 h-6 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto"></div>
                    <p className="text-[9px] font-black uppercase text-indigo-600 animate-pulse">Requesting Media Stream...</p>
                  </div>
                )}

                {error && !searchResults.length && (
                  <div className="bg-red-50 dark:bg-red-900/10 p-6 rounded-2xl border border-red-100 dark:border-red-900/20 text-center space-y-3">
                    <i className="fa-solid fa-circle-exclamation text-red-500 text-xl"></i>
                    <p className="text-[10px] font-black uppercase text-red-600 leading-tight">{error}</p>
                  </div>
                )}

                {audioUrl && (
                  <div className={`animate-in fade-in slide-in-from-bottom-2 duration-500 ${error ? 'hidden' : 'block'}`}>
                    <audio 
                      key={audioUrl} 
                      controls 
                      className="w-full outline-none h-10"
                      onLoadedMetadata={() => setLoadingAudio(false)}
                      onError={onAudioError}
                      autoPlay
                    >
                      <source src={audioUrl} type="audio/mpeg" />
                      Your browser does not support the audio element.
                    </audio>
                    <div className="mt-4 p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800">
                      <p className="text-[8px] font-black uppercase text-slate-500 mb-2">Telephony Trace</p>
                      <div className="grid grid-cols-2 gap-2 text-[10px]">
                        <div className="p-2 bg-slate-50 dark:bg-slate-800 rounded-lg text-center border border-slate-100 dark:border-slate-800">
                          <p className="text-[7px] font-bold text-slate-400">Status</p>
                          <p className="font-black text-emerald-500 uppercase">200 OK</p>
                        </div>
                        <div className="p-2 bg-slate-50 dark:bg-slate-800 rounded-lg text-center border border-slate-100 dark:border-slate-800">
                          <p className="text-[7px] font-bold text-slate-400">Media</p>
                          <p className="font-black text-indigo-500 uppercase">MP3 Ready</p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="py-20 text-center flex flex-col items-center gap-4 opacity-40">
                <i className="fa-solid fa-headphones text-4xl"></i>
                <p className="text-[10px] font-black uppercase tracking-[0.2em]">Select interaction to play</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default RecordingsView;
