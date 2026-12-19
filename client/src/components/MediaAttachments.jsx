import { useState, useRef } from "react";
import { Image as ImageIcon, Video, X, Play, AlertCircle, Maximize2 } from "lucide-react";
import { processMediaFiles } from "../utils/media";

export default function MediaAttachments({
  media = [],
  onChange,
  isEditable = false,
  className = "",
}) {
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState("");
  const [lightboxIndex, setLightboxIndex] = useState(null);
  const fileInputRef = useRef(null);
  const [acceptType, setAcceptType] = useState("image/*,video/*");

  const openPicker = (type) => {
    setError("");
    if (type === "photo") {
      setAcceptType("image/*");
    } else if (type === "video") {
      setAcceptType("video/*");
    } else {
      setAcceptType("image/*,video/*");
    }
    setTimeout(() => {
      fileInputRef.current?.click();
    }, 50);
  };

  const handleFiles = async (e) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setProcessing(true);
    setError("");

    try {
      const { items, errors } = await processMediaFiles(files, media.length);
      if (errors.length > 0) {
        setError(errors.join(" "));
      }
      if (items.length > 0) {
        onChange?.([...media, ...items]);
      }
    } catch (err) {
      setError(err?.message || "Failed to process media file.");
    } finally {
      setProcessing(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const removeMedia = (index) => {
    const next = media.filter((_, i) => i !== index);
    onChange?.(next);
  };

  if (!isEditable && (!media || media.length === 0)) {
    return null;
  }

  return (
    <div className={`space-y-3 ${className}`}>
      {/* Hidden file input for native file selection */}
      {isEditable && (
        <input
          ref={fileInputRef}
          type="file"
          accept={acceptType}
          multiple
          className="hidden"
          onChange={handleFiles}
        />
      )}

      {/* Action Buttons for Composer / Editor */}
      {isEditable && (
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => openPicker("photo")}
            disabled={processing || media.length >= 12}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-ink/15 bg-ink/5 hover:bg-ink/10 text-xs text-ink/80 transition disabled:opacity-50"
            title="Attach photos"
          >
            <ImageIcon size={14} className="text-emerald-600" />
            <span>Add Photo</span>
          </button>

          <button
            type="button"
            onClick={() => openPicker("video")}
            disabled={processing || media.length >= 12}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-ink/15 bg-ink/5 hover:bg-ink/10 text-xs text-ink/80 transition disabled:opacity-50"
            title="Attach short video"
          >
            <Video size={14} className="text-indigo-600" />
            <span>Add Video</span>
          </button>

          {processing && (
            <span className="text-xs text-ink/50 flex items-center gap-1 animate-pulse">
              Processing media...
            </span>
          )}

          {media.length > 0 && (
            <span className="text-xs text-ink/40 font-mono ml-auto">
              {media.length} / 12 items
            </span>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="text-xs text-danger flex items-center gap-1">
          <AlertCircle size={12} />
          {error}
        </p>
      )}

      {/* Media Gallery / Grid */}
      {media.length > 0 && (
        <div
          className={`grid gap-2.5 ${
            media.length === 1
              ? "grid-cols-1"
              : media.length === 2
                ? "grid-cols-2"
                : "grid-cols-2 sm:grid-cols-3"
          }`}
        >
          {media.map((item, idx) => {
            const isVideo = item.type === "video";
            return (
              <div
                key={idx}
                className="relative group rounded-xl overflow-hidden bg-ink/5 border border-ink/10 aspect-video flex items-center justify-center"
              >
                {isVideo ? (
                  isEditable ? (
                    <div className="relative w-full h-full flex items-center justify-center bg-black/80">
                      <video
                        src={item.url}
                        className="w-full h-full object-cover opacity-75"
                        preload="metadata"
                      />
                      <div className="absolute inset-0 flex items-center justify-center">
                        <span className="h-10 w-10 rounded-full bg-white/20 backdrop-blur-md flex items-center justify-center text-white shadow-lg">
                          <Play size={18} className="ml-0.5" />
                        </span>
                      </div>
                      <span className="absolute bottom-2 left-2 text-[10px] px-2 py-0.5 rounded bg-black/60 text-white font-mono uppercase tracking-wider">
                        Video
                      </span>
                    </div>
                  ) : (
                    <video
                      src={item.url}
                      controls
                      playsInline
                      preload="metadata"
                      className="w-full h-full object-contain bg-black"
                    />
                  )
                ) : (
                  <button
                    type="button"
                    onClick={() => setLightboxIndex(idx)}
                    className="w-full h-full block focus:outline-none"
                    title="Click to view full image"
                  >
                    <img
                      src={item.url}
                      alt={item.name || `Photo ${idx + 1}`}
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                      loading="lazy"
                    />
                    {!isEditable && (
                      <span className="absolute bottom-2 right-2 p-1.5 rounded-lg bg-black/50 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                        <Maximize2 size={12} />
                      </span>
                    )}
                  </button>
                )}

                {/* Remove button in edit mode */}
                {isEditable && (
                  <button
                    type="button"
                    onClick={() => removeMedia(idx)}
                    aria-label="Remove media item"
                    title="Remove item"
                    className="absolute top-2 right-2 h-7 w-7 rounded-full bg-black/70 hover:bg-black text-white flex items-center justify-center shadow-md transition"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Lightbox for full photo viewing */}
      {lightboxIndex !== null && media[lightboxIndex] && (
        <div
          className="fixed inset-0 z-[300] bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setLightboxIndex(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxIndex(null)}
            className="absolute top-4 right-4 h-10 w-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition"
          >
            <X size={20} />
          </button>
          <div
            className="max-w-4xl max-h-[85vh] flex items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            {media[lightboxIndex].type === "video" ? (
              <video
                src={media[lightboxIndex].url}
                controls
                autoPlay
                playsInline
                className="max-w-full max-h-[80vh] rounded-2xl shadow-2xl"
              />
            ) : (
              <img
                src={media[lightboxIndex].url}
                alt={media[lightboxIndex].name || "Journal photo"}
                className="max-w-full max-h-[80vh] object-contain rounded-2xl shadow-2xl"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
