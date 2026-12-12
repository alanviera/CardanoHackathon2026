// The six demo roles of a garantia agreement, with the PUBLIC chain data each
// one contributes to an agreement's terms: a bech32 address and a payment key
// hash. These are NOT secrets — they are copied from
// ../garantia-secrets/preprod-role-pubinfo.json (addresses + payment_key_hash).
// The real mnemonics live outside the repo and never reach the frontend; for a
// live demo the presenter imports each role's wallet into their CIP-30
// extension and switches accounts to match the selected role here.

export type RoleId = "A" | "B" | "O1" | "O2" | "O3" | "R";

export type Role = {
  id: RoleId;
  /** Plain-Spanish name shown in the UI (glossary vocabulary). */
  label: string;
  /** One-line description of what this role does. */
  blurb: string;
  address: string;
  /** Payment key hash (hex) that goes into the datum credentials. */
  paymentKeyHash: string;
};

export const ROLES: Record<RoleId, Role> = {
  A: {
    id: "A",
    label: "Depositante (A)",
    blurb: "Aporta el capital, acepta las condiciones y puede impugnar un reclamo.",
    address:
      "addr_test1qrr77xm9fdygrsaekxs8xzkhen8wh0g0qd8c3jmrkgzctzuw2gmrt7yscu0pfrskv2t4sw54h63a9n8xtduepzr6tqrq09qqpq",
    paymentKeyHash: "c7ef1b654b4881c3b9b1a0730ad7ccceebbd0f034f88cb63b205858b",
  },
  B: {
    id: "B",
    label: "Beneficiario (B)",
    blurb: "A su favor se constituye la garantía; puede presentar un reclamo.",
    address:
      "addr_test1qpjqjchmrudutj2ffv6845cerpd0d35vm6qjel9leppzyl9rwwv890ev3ndhlfkhuyppnxq8p5xgkywdcqcw0w0vk00qrdex7w",
    paymentKeyHash: "640962fb1f1bc5c9494b347ad319185af6c68cde812cfcbfc842227c",
  },
  O1: {
    id: "O1",
    label: "Certificador 1 (O1)",
    blurb: "Verifica evidencia y firma una atestación. Se necesitan 2 de 3.",
    address:
      "addr_test1qq80c5znjcfv73aj33d5txs2k5uxsmgrmgjdcplu4jtc8s6qdnd6ctk69qv4av82qaj2pmfh5fk3zrd7fmlywk07f2qs67cs0g",
    paymentKeyHash: "0efc50539612cf47b28c5b459a0ab538686d03da24dc07fcac9783c3",
  },
  O2: {
    id: "O2",
    label: "Certificador 2 (O2)",
    blurb: "Verifica evidencia y firma una atestación. Se necesitan 2 de 3.",
    address:
      "addr_test1qzjl4farlmtdpkxz6uuxgxdh8tmrva3ahn6de0vm3grqxqlsca62xeck37cnnhzvse4vg5wq0jzq4w2c7n49wm5auhkqmqksgv",
    paymentKeyHash: "a5faa7a3fed6d0d8c2d7386419b73af636763dbcf4dcbd9b8a060303",
  },
  O3: {
    id: "O3",
    label: "Certificador 3 (O3)",
    blurb: "Verifica evidencia y firma una atestación. Se necesitan 2 de 3.",
    address:
      "addr_test1qq40wkhgvqq6fychayw2pm6kw8gxpvxcsjczaxz4ufr779pgkkf2m0p32vwu5gnay9h2ypdfyzkr6v9errq3umug9evs9cy93p",
    paymentKeyHash: "2af75ae86001a49317e91ca0ef5671d060b0d884b02e9855e247ef14",
  },
  R: {
    id: "R",
    label: "Árbitro (R)",
    blurb: "Resuelve una disputa con un reparto acotado entre A y B.",
    address:
      "addr_test1qzm2xzqy46ddu4aqrn0k4ec3cmg4apyrz90mexgfhteldch4yc3nv24zhr4y29j23cm7pwdc6mmfumeclgjhfak5ggcsqhj6et",
    paymentKeyHash: "b6a30804ae9ade57a01cdf6ae711c6d15e8483115fbc9909baf3f6e2",
  },
};

export const ROLE_ORDER: RoleId[] = ["A", "B", "O1", "O2", "O3", "R"];
