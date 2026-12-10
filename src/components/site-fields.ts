import type { FieldDef } from "@/components/forms";
import { PARISHES } from "@/lib/constants";
export function siteFields(customers: Array<[string, string]>): FieldDef[] {
  return [
    { name: "siteCode", label: "Site ID", required: true }, { name: "name", label: "Site name", required: true },
    { name: "customerId", label: "Customer / network operator", type: "select", options: customers },
    { name: "parish", label: "Parish", type: "select", required: true, options: PARISHES.map(([k, v]) => [k, v]) },
    { name: "latitude", label: "Latitude", type: "number", step: "0.000001", help: "Jamaica ≈ 17.7 – 18.6" }, { name: "longitude", label: "Longitude", type: "number", step: "0.000001", help: "Jamaica ≈ -78.4 – -76.2" },
    { name: "address", label: "Site address", span: 2 }, { name: "siteType", label: "Site type", placeholder: "Greenfield / Rooftop / Indoor" },
    { name: "towerType", label: "Tower type", placeholder: "Monopole / Lattice / Guyed" }, { name: "towerHeightM", label: "Tower height (m)", type: "number", step: "0.1" },
    { name: "siteContact", label: "Site contact" }, { name: "technologies", label: "Technologies", type: "tags", placeholder: "4G LTE, 5G NR" },
    { name: "frequencyBands", label: "Frequency bands", type: "tags", placeholder: "B3, B7, n78" },
    { name: "accessRequirements", label: "Access requirements", type: "textarea" }, { name: "equipmentInfo", label: "Equipment information", type: "textarea" },
    { name: "safetyInfo", label: "Safety information", type: "textarea" },
  ];
}
