import { useRef, type ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { api, assetUrl, type ProductRead } from "@/lib/api";
import type { CertificateType } from "@/lib/publicApi";
import type { Fields } from "./Fields";
import { confirmSheet, Cover, Note } from "./Controls";
import { MAX_PHOTOS, MAX_DOC_BYTES, MAX_PHOTO_BYTES, DOC_TYPES, PHOTO_TYPES } from "./model";

export type Run = (label: string, job: () => Promise<void>) => void;
export function Photos({ form, change, show, run }: Fields & { run: Run }) {
  const file = useRef<HTMLInputElement>(null);
  const photos = form.photos;
  function upload(items: File[]) {
    if (!items.length) return;
    run("Uploading", async () => {
      if (items.length + photos.length > MAX_PHOTOS) throw Error("Choose up to five photos per listing.");
      if (items.some((f) => !PHOTO_TYPES.includes(f.type) || f.size > MAX_PHOTO_BYTES))
        throw Error("Use JPG, PNG or WebP files up to 5 MB each.");
      const added: string[] = [];
      try {
        for (const item of items) added.push((await api.uploadProductPhoto(item)).url);
      } finally {
        if (added.length) change({ photos: [...photos, ...added] });
      }
    });
  }
  function inspect(i: number) {
    const move = (to: number) => {
      const next = [...photos];
      next.splice(i, 1);
      if (to >= 0) next.splice(to, 0, photos[i]);
      change({ photos: next });
      show(null);
    };
    show({
      title: "Product photo " + (i + 1),
      style: "inspector",
      body: (
        <>
          <div className="inspect">
            <Cover form={form} index={i} />
          </div>
          <div className="buttons">
            <button className="circle" disabled={!i} aria-label="Move earlier" onClick={() => move(i - 1)}>
              <Icon name="chevron-left" />
            </button>
            <button
              className="circle"
              disabled={i + 1 === photos.length}
              aria-label="Move later"
              onClick={() => move(i + 1)}
            >
              <Icon name="chevron-right" />
            </button>
            <button className="circle" aria-label="Remove photo" onClick={() => move(-1)}>
              <Icon name="trash" />
            </button>
            <button className="cta" disabled={!i} onClick={() => move(0)}>
              {i ? "Set as cover" : "Cover"}
            </button>
          </div>
        </>
      ),
    });
  }
  return (
    <div
      className="media"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        upload(Array.from(e.dataTransfer.files));
      }}
    >
      <div className="inlineTitle">
        <b>Product photos</b>
        <small>
          {photos.length} / {MAX_PHOTOS}
        </small>
      </div>
      <div className="pictures">
        {photos.map((src, i) => (
          <button className="tile" key={src + i} aria-label={"Photo " + (i + 1)} onClick={() => inspect(i)}>
            <Cover form={form} index={i} />
            {!i && <small>Cover</small>}
            <Icon name="more" />
          </button>
        ))}
        {photos.length < MAX_PHOTOS && (
          <button
            className="addTile"
            onClick={() =>
              show({
                title: "Add product photos",
                body: (
                  <>
                    <Note icon="image">JPG, PNG or WebP · Up to 5 MB per photo</Note>
                    <button className="cta" onClick={() => file.current?.click()}>
                      Choose photos
                    </button>
                  </>
                ),
              })
            }
          >
            <Icon name="plus" />
            <span>Add photo</span>
          </button>
        )}
      </div>
      <input
        hidden
        type="file"
        accept={PHOTO_TYPES.join(",")}
        multiple
        ref={file}
        onChange={(e) => {
          const items = Array.from(e.target.files ?? []);
          e.target.value = "";
          show(null);
          upload(items);
        }}
      />
    </div>
  );
}

export function DocumentRow({
  type,
  product,
  show,
  run,
  saveDraft,
  replace,
  live,
  category,
}: Pick<Fields, "show"> & {
  type: CertificateType;
  product: ProductRead | null;
  run: Run;
  saveDraft: () => Promise<ProductRead | null>;
  replace: (p: ProductRead) => void;
  live: boolean;
  category: string;
}) {
  const file = useRef<HTMLInputElement>(null);
  const cert = product?.certificates.find((c) => c.certificateTypeId === type.id);
  function remove() {
    if (!product || !cert) return;
    confirmSheet(
      show,
      "Remove document?",
      cert.filename,
      "Remove",
      () =>
        run("Removing", async () => {
          await api.deleteProductCertificate(product.id, cert.id);
          replace({ ...product, certificates: product.certificates.filter((c) => c.id !== cert.id) });
        }),
      true,
    );
  }
  function attach(item: File) {
    run("Uploading", async () => {
      if (!DOC_TYPES.includes(item.type) || item.size > MAX_DOC_BYTES)
        throw Error("Choose a PDF, JPG, PNG or WebP up to 10 MB.");
      const saved = !product || (!live && product.category !== category) ? await saveDraft() : product;
      if (!saved) return;
      const next = await api.uploadProductCertificate(saved.id, type.id, item);
      replace({
        ...saved,
        certificates: [...saved.certificates.filter((c) => c.certificateTypeId !== type.id), next],
      });
    });
  }
  function open() {
    let summary: ReactNode = "PDF, JPG, PNG or WebP · Up to 10 MB";
    if (cert)
      summary = (
        <a href={assetUrl(cert.url)} target="_blank" rel="noopener noreferrer" className="underline">
          {cert.filename} · {cert.visibility === "internal" ? "Internal" : "Downloadable"}
        </a>
      );
    show({
      title: type.name,
      body: (
        <>
          <Note icon="file">{summary}</Note>
          {type.helpText && <p>{type.helpText}</p>}
          <p>
            {!product || (!live && product.category !== category) ? "Uploading saves your draft first. " : ""}
            Documents attach immediately. New files are internal until approved.
          </p>
          <div className="buttons">
            {cert && !(live && type.isRequired) && (
              <button className="minor" onClick={remove}>
                Remove
              </button>
            )}
            <button className="cta" onClick={() => file.current?.click()}>
              <Icon name="upload" />
              {cert ? "Replace file" : "Choose a file"}
            </button>
          </div>
        </>
      ),
    });
  }
  return (
    <div className="doc">
      <Icon name="file" />
      <div>
        <b>{type.name}</b>
        <small className={cert ? "ok" : ""}>
          {cert ? cert.filename : type.isRequired ? "Required" : "Optional"}
        </small>
      </div>
      <button
        className={"circle " + (cert ? "good" : "")}
        aria-label={(cert ? "Manage " : "Upload ") + type.name}
        onClick={open}
      >
        <Icon name={cert ? "check" : "upload"} />
      </button>
      <input
        ref={file}
        hidden
        type="file"
        accept={DOC_TYPES.join(",")}
        onChange={(e) => {
          const item = e.target.files?.[0];
          e.target.value = "";
          show(null);
          if (item) attach(item);
        }}
      />
    </div>
  );
}
