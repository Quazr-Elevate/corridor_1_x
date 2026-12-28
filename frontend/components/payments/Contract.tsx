import Link from "next/link";
import { money, paymentLabel } from "@/lib/trade";
import { contractPath } from "@/lib/sellerHome";
import { Icon } from "@/components/ui/Icon";
import { LotCover } from "@/components/market/LotPhoto";
import type { Schedule } from "./model";

type ContractData = Pick<Schedule, "product" | "category" | "id" | "sheet" | "currency" | "total" | "code">;

export function Contract({ data, badge }: { data: ContractData; badge?: string }) {
  const { product, category, id, sheet, currency, total, code } = data;
  const value = currency ? money(total, currency) : "Pending";
  return (
    <section className="paper pay-contract">
      <Link className="pay-cover" href={contractPath(id)}>
        <span className="sr-only">Purchase contract · </span>
        <span className="pay-photo">
          <LotCover category={category} priority />
        </span>
        <div>
          <small>{code} · SELLER</small>
          <h2>{product}</h2>
        </div>
        <b className={badge ? "dc-badge" : undefined}>{badge ?? value}</b>
        <Icon name="chevron-right" />
      </Link>
      <div className="pay-facts">
        <div>
          <small>Contract value{currency && " · " + currency}</small>
          <strong>{value}</strong>
        </div>
        {sheet && (
          <dl>
            <div>
              <dt>Quantity</dt>
              <dd>
                {sheet.quantity} {sheet.unit}
              </dd>
            </div>
            <div>
              <dt>Unit price</dt>
              <dd>{money(sheet.priceMinor, currency)}</dd>
            </div>
            <div>
              <dt>Terms</dt>
              <dd>{paymentLabel(sheet.paymentTerms)}</dd>
            </div>
          </dl>
        )}
        <Link className="ts-second" href={contractPath(id)}>
          <Icon name="file" /> Purchase contract
        </Link>
      </div>
    </section>
  );
}
