/** CAEN Rev.2 (= NACE Rev.2) division labels, keyed by 2-digit code. */
export const CAEN_DIVISIONS: Record<string, string> = {
  "01": "Agricultură", "02": "Silvicultură", "03": "Pescuit",
  "05": "Extracția cărbunelui", "06": "Extracție de petrol și gaze", "07": "Extracția minereurilor metalifere", "08": "Alte activități extractive", "09": "Servicii pentru extracție",
  "10": "Produse alimentare", "11": "Băuturi", "12": "Tutun", "13": "Textile", "14": "Îmbrăcăminte",
  "15": "Pielărie și încălțăminte", "16": "Produse din lemn", "17": "Hârtie", "18": "Tipărire",
  "19": "Cocs și produse petroliere", "20": "Substanțe chimice", "21": "Produse farmaceutice", "22": "Cauciuc și mase plastice",
  "23": "Minerale nemetalice", "24": "Metalurgie", "25": "Construcții și produse metalice",
  "26": "Electronice și optică", "27": "Echipamente electrice", "28": "Mașini și utilaje",
  "29": "Autovehicule", "30": "Alte mijloace de transport", "31": "Mobilă",
  "32": "Alte activități industriale", "33": "Reparare și instalare de utilaje",
  "35": "Energie electrică și gaze", "36": "Captarea și distribuția apei", "37": "Canalizare", "38": "Gestionarea deșeurilor", "39": "Decontaminare",
  "41": "Construcții de clădiri", "42": "Lucrări de geniu civil", "43": "Lucrări speciale de construcții",
  "45": "Comerț și reparații auto", "46": "Comerț cu ridicata", "47": "Comerț cu amănuntul",
  "49": "Transporturi terestre", "50": "Transporturi pe apă", "51": "Transporturi aeriene", "52": "Depozitare și logistică", "53": "Poștă și curierat",
  "55": "Cazare", "56": "Restaurante și alimentație publică",
  "58": "Editare", "59": "Film și video", "60": "Radio și televiziune", "61": "Telecomunicații",
  "62": "Servicii IT", "63": "Servicii informatice",
  "64": "Servicii financiare", "65": "Asigurări", "66": "Servicii financiare auxiliare",
  "68": "Imobiliare",
  "69": "Juridic și contabilitate", "70": "Consultanță în management", "71": "Arhitectură și inginerie",
  "72": "Cercetare-dezvoltare", "73": "Publicitate și studii de piață", "74": "Alte servicii profesionale", "75": "Activități veterinare",
  "77": "Închirieri și leasing", "78": "Recrutare și plasare de personal", "79": "Agenții de turism", "80": "Pază și protecție",
  "81": "Servicii pentru clădiri", "82": "Servicii de birou",
  "84": "Administrație publică", "85": "Educație",
  "86": "Sănătate", "87": "Îngrijire rezidențială", "88": "Asistență socială",
  "90": "Activități artistice", "91": "Biblioteci și muzee", "92": "Jocuri de noroc", "93": "Sport și recreere",
  "94": "Organizații asociative", "95": "Repararea bunurilor", "96": "Alte servicii personale",
  "97": "Gospodării ca angajatori", "98": "Gospodării (consum propriu)", "99": "Organizații extrateritoriale",
};

export function caenLabel(code: string | null | undefined): string | null {
  if (!code) return null;
  const div = code.slice(0, 2);
  const name = CAEN_DIVISIONS[div];
  return name ? `${code} · ${name}` : code;
}
