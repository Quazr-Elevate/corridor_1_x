"use client";

import { useEffect, useRef, useState } from "react";
import { api, ApiError, assetUrl, type Me } from "@/lib/api";
import { Icon } from "@/components/ui/Icon";
import { HoldButton } from "@/components/ui/Controls";
import { useToast } from "@/components/ui/Toast";
import { initials } from "./ProfileOverview";
import { ProfileDialog } from "./ProfileDialog";

const photos = {
  Wheat: "/media/gen/wheat-1280.webp",
  Spices: "/media/gen/spices-1280.webp",
  Warehouse: "/media/gen/warehouse-1536.webp",
};
type Slot = "logo" | "banner";

function useImage() {
  const [image, setImage] = useState<{ file: File; url: string }>();
  const choose = (file?: File) => setImage(file && { file, url: URL.createObjectURL(file) });
  useEffect(
    () => () => {
      if (image) URL.revokeObjectURL(image.url);
    },
    [image],
  );
  return [image, choose] as const;
}

// The branding endpoint stores an image, not a focal point. Export exactly
// the selected 3:1 crop, keeping the original upload out of local storage.
async function crop(src: string, y: number) {
  const image = new Image();
  image.src = src;
  await image.decode();
  const width = Math.min(image.naturalWidth, image.naturalHeight * 3);
  const height = width / 3;
  const canvas = document.createElement("canvas");
  canvas.width = Math.min(1920, width);
  canvas.height = Math.round(canvas.width / 3);
  const context = canvas.getContext("2d");
  if (!context) throw Error();
  context.drawImage(
    image,
    (image.naturalWidth - width) / 2,
    ((image.naturalHeight - height) * y) / 100,
    width,
    height,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  return new Promise<File>((resolve, reject) =>
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(new File([blob], "banner.jpg", { type: blob.type }));
        else reject(Error());
      },
      "image/jpeg",
      0.93,
    ),
  );
}

export function BrandingSection({
  me,
  name,
  refresh,
  onDirty,
}: {
  onDirty: (dirty: boolean) => void;
  me: Me;
  name: string;
  refresh: () => Promise<void>;
}) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [slot, setSlot] = useState<Slot>("logo");
  const [logo, setLogo] = useImage();
  const [banner, setBanner] = useImage();
  const [sample, setSample] = useState("");
  const [position, setPosition] = useState(50);
  const [remove, setRemove] = useState<Slot>();
  const [busy, setBusy] = useState(false);
  const logoSrc = logo?.url || assetUrl(me.branding?.logoUrl);
  const bannerSrc = banner?.url || sample || assetUrl(me.branding?.bannerUrl);
  const changed = Boolean(sample || banner || logo);
  useEffect(() => {
    onDirty(changed);
    return () => onDirty(false);
  }, [changed, onDirty]);

  async function save() {
    if (busy) return;
    setBusy(true);
    let updated = false;
    try {
      if (remove) {
        await api.deleteBranding(remove);
        updated = true;
      } else {
        if (logo) {
          await api.uploadBranding("logo", logo.file);
          updated = true;
          setLogo(undefined);
        }
        if (sample || banner) {
          await api.uploadBranding("banner", await crop(bannerSrc, position));
          updated = true;
          setBanner(undefined);
          setSample("");
          setPosition(50);
        }
      }
      toast("Branding updated", "verified");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Couldn’t update that image. Try again.", "frozen");
    } finally {
      if (updated) await refresh();
      setRemove(undefined);
      setBusy(false);
    }
  }

  function pick(kind: Slot) {
    setSlot(kind);
    input.current?.click();
  }
  const photo = (src: string) => (src ? `url(${JSON.stringify(src)})` : undefined);
  return (
    <fieldset disabled={busy} className="sheetContent brandView">
      <div className="bp-intro">
        <div className="head">
          <h2>Branding</h2>
          {changed ? (
            <button
              className="smallPill"
              onClick={() => {
                setLogo(undefined);
                setBanner(undefined);
                setSample("");
                setPosition(50);
              }}
            >
              Reset
            </button>
          ) : (
            (bannerSrc || logoSrc) && (
              <div className="removeImages">
                {logoSrc && (
                  <button className="textlink" onClick={() => setRemove("logo")}>
                    Remove logo
                  </button>
                )}
                {bannerSrc && (
                  <button className="textlink" onClick={() => setRemove("banner")}>
                    Remove banner
                  </button>
                )}
              </div>
            )
          )}
        </div>
        <p>Use images suitable for public display. JPG, PNG or WebP up to 5 MB.</p>
      </div>
      <div className="previewCover">
        <div style={{ backgroundImage: photo(bannerSrc), backgroundPosition: `center ${position}%` }} />
        <span className="mini-logo" style={{ backgroundImage: photo(logoSrc) }}>
          {!logoSrc && initials(name)}
        </span>
        <span>
          <strong>{name}</strong>Business profile
        </span>
      </div>
      <div className="coverChoices">
        {Object.entries(photos).map(([label, url]) => (
          <button
            className="sample"
            aria-label={label}
            key={url}
            aria-pressed={sample === url}
            onClick={() => {
              setBanner(undefined);
              setSample(url);
              setPosition(50);
            }}
            style={{ backgroundImage: photo(url) }}
          >
            <Icon name="check" />
          </button>
        ))}
        <button className="sample" aria-label="Upload banner" onClick={() => pick("banner")}>
          <Icon name="upload" />
        </button>
      </div>
      {banner || sample ? (
        <label className="position">
          Position
          <input
            type="range"
            aria-label="Banner position"
            min={0}
            max={100}
            value={position}
            onChange={(e) => setPosition(Number(e.target.value))}
          />
        </label>
      ) : (
        <span className="formHint">
          <Icon name="info" />
          Changing branding keeps your verification status.
        </span>
      )}
      <div className="actions">
        <button className="quiet" onClick={() => pick("logo")}>
          <Icon name="image" />
          Change logo
        </button>
        <button className="mainAction" disabled={!changed || busy} onClick={save}>
          {busy ? "Saving…" : "Save branding"}
          <Icon name="check" />
        </button>
      </div>
      <input
        type="file"
        hidden
        ref={input}
        accept="image/jpeg,image/png,image/webp"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          if (
            !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
            !file.size ||
            file.size > 5 * 1024 * 1024
          ) {
            return toast("Choose a JPG, PNG or WebP up to 5 MB.", "frozen");
          }
          if (slot === "logo") setLogo(file);
          else {
            setBanner(file);
            setSample("");
            setPosition(50);
          }
        }}
      />
      {remove && (
        <ProfileDialog
          decision title={`Remove ${remove}?`}
          close={() => {
            if (!busy) setRemove(undefined);
          }}
        >
          <p>Remove this public image from your business profile?</p>
          <HoldButton className="danger-hold" tone="danger" size="md" loading={busy} onCommit={save}>
            Remove
          </HoldButton>
        </ProfileDialog>
      )}
    </fieldset>
  );
}
