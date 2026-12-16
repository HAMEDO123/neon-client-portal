/**
 * The demo project App Review opens in the client's app (ios/Client).
 *
 *   DATABASE_URL=postgres://… npx tsx prisma/seed-review-demo.ts
 *
 * Unlike prisma/seed.ts this is meant for the live database, so:
 *  - it reads DATABASE_URL from the environment and loads no env file
 *    (`.env.local` points at the development database, on purpose);
 *  - it touches one project, the one with the id below, and nothing else;
 *  - run again, it keeps the project's link and code — the code is written in
 *    the App Review notes and must not change while the app is in review or on
 *    sale — and puts the content back as it was, with the approvals pending
 *    again (an answered approval cannot be answered twice).
 *
 * The pictures are the studio's own renders, served by the site itself from
 * public/review-demo/. The project is published, not protected ("Share the
 * Proposal Secured" off) so a reviewer can take screenshots, and it is not on
 * the public portfolio.
 */
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { generateAccessCode, formatCode } from "../src/lib/client-codes";
import { generateProjectToken } from "../src/lib/tokens";

const PROJECT_ID = "app-review-demo";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("Set DATABASE_URL to the database the demo project goes in. No env file is read.");
  process.exit(1);
}

const pool = new Pool({ connectionString: url });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

const file = (name: string) => `/review-demo/${name}`;

const spaces: { name: string; images: { file: string; caption: string; before?: string }[] }[] = [
  {
    name: "Living Room",
    images: [
      { file: "22_living_wide_sofa.jpg", caption: "Living room — the whole room from the window", before: "22_before.jpg" },
      { file: "23_living_tv_wall.jpg", caption: "Living room — TV wall" },
      { file: "25_sofa_frontal.jpg", caption: "Living room — the sofa" },
      { file: "26_lounge_chair_hero.jpg", caption: "Living room — leather lounge chair" },
      { file: "28_coffee_table_close.jpg", caption: "Living room — marble coffee table" },
    ],
  },
  {
    name: "Dining",
    images: [
      { file: "03_dining_wide.jpg", caption: "Dining — the table by the window" },
      { file: "05_dining_table_close.jpg", caption: "Dining — marble top" },
      { file: "06_dining_pendant_close.jpg", caption: "Dining — linen pendant" },
    ],
  },
  {
    name: "Kitchen",
    images: [
      { file: "14_kitchen_open_wide.jpg", caption: "Kitchen — open to the living room" },
      { file: "15_waterfall_marble.jpg", caption: "Kitchen — waterfall marble counter" },
      { file: "16_coffee_machine_close.jpg", caption: "Kitchen — coffee corner" },
    ],
  },
  {
    name: "Bedroom",
    images: [
      { file: "35_bedroom_wide.jpg", caption: "Bedroom — the whole room" },
      { file: "37_bed_frontal.jpg", caption: "Bedroom — headboard wall" },
      { file: "40_nightstand_lamp.jpg", caption: "Bedroom — nightstand" },
      { file: "42_reading_corner.jpg", caption: "Bedroom — reading corner" },
      { file: "36_bedroom_window.jpg", caption: "Bedroom — towards the window" },
    ],
  },
  {
    name: "Bathroom",
    images: [
      { file: "47_bath_from_passage.jpg", caption: "Bathroom — from the passage" },
      { file: "48_bath_shower.jpg", caption: "Bathroom — shower" },
      { file: "51_basin_close.jpg", caption: "Bathroom — basin and brass tap" },
    ],
  },
  {
    name: "Entrance",
    images: [
      { file: "01_entrance_wide.jpg", caption: "Entrance — arriving" },
      { file: "02_entrance_from_corridor.jpg", caption: "Entrance — from the corridor" },
    ],
  },
];

const hotspots = [
  { xPercent: 62, yPercent: 66, label: "Leather Lounge Chair", category: "Furniture", description: "Cognac full-grain leather in a walnut shell, on a swivel base." },
  { xPercent: 46, yPercent: 37, label: "Arc Floor Lamp", category: "Lighting", description: "Polished chrome dome on a long arc, dimmable." },
  { xPercent: 20, yPercent: 78, label: "Linen Sofa", category: "Furniture", description: "Three-seat sofa in warm grey linen with loose cushions." },
  { xPercent: 77, yPercent: 50, label: "Walnut Wall Panelling", category: "Material", description: "Walnut veneer panels with a concealed door.", linkLabel: "Custom joinery by NEON" },
];

const boq = [
  { category: "Flooring", name: "Porcelain Flooring", specification: "120×60 porcelain, matte finish", unit: "m²", quantity: 58, unitPrice: 18, relatedSpace: "Living Room, Dining, Bedroom", relatedDrawing: "A-101" },
  { category: "Paint", name: "Interior Wall Paint", specification: "Premium interior paint, washable matte", unit: "m²", quantity: 140, unitPrice: 3.5 },
  { category: "Gypsum", name: "Gypsum Ceiling", specification: "Moisture-resistant board, recessed lighting cutouts", unit: "m²", quantity: 58, unitPrice: 9 },
  { category: "Joinery", name: "Walnut Wall Panelling", specification: "Walnut veneer on MDF, concealed door", unit: "m²", quantity: 22, unitPrice: 95, relatedSpace: "Living Room, Entrance" },
  { category: "Joinery", name: "Wardrobe", specification: "Built-in, walnut veneer, soft-close", unit: "lm", quantity: 3.2, unitPrice: 210, relatedSpace: "Entrance" },
  { category: "Joinery", name: "Kitchenette Cabinetry", specification: "Lacquer base units with integrated hob and sink", unit: "lm", quantity: 3.4, unitPrice: 620, relatedSpace: "Kitchen" },
  { category: "Stone", name: "Marble Waterfall Counter", specification: "White marble, 20 mm, mitred waterfall edge", unit: "m²", quantity: 4.5, unitPrice: 160, relatedSpace: "Kitchen" },
  { category: "Sanitary", name: "Sanitary Ware Set", specification: "Basin, WC and brushed brass mixers", unit: "set", quantity: 1, unitPrice: 680, relatedSpace: "Bathroom" },
  { category: "Lighting", name: "Lighting Fixtures", specification: "Recessed LED downlights and pendants", unit: "pcs", quantity: 26, unitPrice: 35 },
  { category: "Electrical", name: "Electrical Points", specification: "Sockets, switches and data points", unit: "pcs", quantity: 38, unitPrice: 12 },
];

const materials = [
  { category: "Marble", name: "White Marble — Waterfall Counter", color: "White with grey veining", finish: "Polished", specification: "Kitchenette counter with a mitred waterfall edge", estimatedQty: "4.5 m²", relatedSpaces: "Kitchen", image: "15_waterfall_marble.jpg" },
  { category: "Wood", name: "Walnut Veneer Panelling", color: "Natural walnut", finish: "Matte lacquer", specification: "Wall panels and the TV unit, with a concealed door", estimatedQty: "22 m²", relatedSpaces: "Living Room, Entrance", image: "32_tv_unit_ceramics.jpg" },
  { category: "Fabric", name: "Linen Upholstery", color: "Warm grey", finish: "Textured weave", specification: "Sofa and loose cushions", relatedSpaces: "Living Room", image: "30_sofa_cushions_close.jpg" },
  { category: "Leather", name: "Full-Grain Leather", color: "Cognac", finish: "Matte", specification: "Lounge chair upholstery", relatedSpaces: "Living Room", image: "27_leather_close.jpg" },
  { category: "Metal", name: "Brushed Brass Fittings", finish: "Brushed brass", specification: "Basin mixer, shower set and accessories", relatedSpaces: "Bathroom", image: "51_basin_close.jpg" },
  { category: "Lighting", name: "Linen Drum Pendant", color: "Natural linen", finish: "Brass fittings", specification: "Pendant over the dining table, dimmable", relatedSpaces: "Dining", image: "06_dining_pendant_close.jpg" },
  { category: "Wood", name: "Walnut Slat Ceiling Canopy", color: "Natural walnut", finish: "Matte", specification: "Slatted canopy with concealed LED strip", relatedSpaces: "Kitchen", image: "20_walnut_canopy.jpg" },
];

const furniture = [
  { name: "Linen Sofa", dimensions: "220 × 95 cm", quantity: 1, finish: "Warm grey linen", space: "Living Room", image: "25_sofa_frontal.jpg" },
  { name: "Round Marble Dining Table", dimensions: "Ø 110 cm", quantity: 1, finish: "White marble top", space: "Dining", image: "05_dining_table_close.jpg" },
  { name: "Marble Coffee Table", dimensions: "Ø 70 cm", quantity: 1, finish: "Marble and black steel", space: "Living Room", image: "28_coffee_table_close.jpg" },
  { name: "Upholstered Bed", dimensions: "180 × 200 cm", quantity: 1, finish: "Fabric, tufted leather headboard", space: "Bedroom", image: "37_bed_frontal.jpg" },
  { name: "Leather Lounge Chair", dimensions: "85 × 85 × 80 cm", quantity: 1, finish: "Cognac leather, walnut shell", space: "Living Room", image: "26_lounge_chair_hero.jpg" },
  { name: "Walnut TV Unit", brand: "Custom joinery by NEON", dimensions: "280 × 45 × 40 cm", quantity: 1, finish: "Walnut veneer", space: "Living Room", image: "32_tv_unit_ceramics.jpg" },
];

const pricing = [
  { category: "Interior Works", label: "Interior Works", description: "Flooring, walls, ceiling and finishes across all spaces.", amount: 9800 },
  { category: "Joinery", label: "Joinery", description: "Wall panelling, wardrobe, kitchenette and TV unit.", amount: 7400 },
  { category: "Electrical", label: "Electrical", description: "Power, lighting, low current and data points.", amount: 2600 },
  { category: "HVAC", label: "HVAC", description: "AC layout, diffusers and equipment.", amount: 1900 },
  { category: "Furniture", label: "Furniture & Styling", description: "Loose furniture, styling and accessories.", amount: 6200 },
  { category: "Other", label: "Smart Lighting Package", description: "Optional scene control and dimming for every room.", amount: 950, isOptional: true },
];

async function main() {
  const host = new URL(url!).host;
  const existing = await prisma.project.findUnique({ where: { id: PROJECT_ID }, select: { token: true, accessCode: true } });

  const details = {
    name: "Hotel Apartment 16",
    clientName: "Ahmad Al-Fulan",
    location: "Abdoun, Amman, Jordan",
    projectType: "Interior Design & Execution Package",
    description:
      "A complete interior for a serviced hotel apartment: warm walnut, soft linen and marble, with joinery designed piece by piece for the space.",
    coverImageUrl: file("24_living_to_glass.jpg"),
    publishState: "PUBLISHED" as const,
    pipelineStatus: "EXECUTION" as const,
    currentStage: "PRICING" as const,
    completionPercent: 78,
    showPricing: true,
    showDetailedPricing: true,
    showBoqQuantities: true,
    showBoqPrices: false,
    allowDownloads: true,
    watermarkEnabled: false,
    secureShare: false,
  };

  // Everything the project holds, out and back in. Its children go with their parents.
  await prisma.$transaction([
    prisma.gallerySpace.deleteMany({ where: { projectId: PROJECT_ID } }),
    prisma.drawing.deleteMany({ where: { projectId: PROJECT_ID } }),
    prisma.document.deleteMany({ where: { projectId: PROJECT_ID } }),
    prisma.boqItem.deleteMany({ where: { projectId: PROJECT_ID } }),
    prisma.material.deleteMany({ where: { projectId: PROJECT_ID } }),
    prisma.furnitureItem.deleteMany({ where: { projectId: PROJECT_ID } }),
    prisma.pricingItem.deleteMany({ where: { projectId: PROJECT_ID } }),
    prisma.approval.deleteMany({ where: { projectId: PROJECT_ID } }),
    prisma.comment.deleteMany({ where: { projectId: PROJECT_ID } }),
    prisma.projectActivity.deleteMany({ where: { projectId: PROJECT_ID } }),
  ]);

  const project = existing
    ? await prisma.project.update({
        where: { id: PROJECT_ID },
        data: { ...details, accessCode: existing.accessCode ?? generateAccessCode() },
      })
    : await prisma.project.create({
        data: { id: PROJECT_ID, token: generateProjectToken(details.name), accessCode: generateAccessCode(), ...details },
      });

  for (const [i, space] of spaces.entries()) {
    const created = await prisma.gallerySpace.create({ data: { projectId: project.id, name: space.name, order: i } });
    for (const [j, img] of space.images.entries()) {
      const image = await prisma.galleryImage.create({
        data: {
          spaceId: created.id,
          imageUrl: file(img.file),
          caption: img.caption,
          isBeforeAfter: !!img.before,
          beforeImageUrl: img.before ? file(img.before) : null,
          order: j,
        },
      });
      if (img.before) {
        await prisma.imageHotspot.createMany({ data: hotspots.map((spot, order) => ({ imageId: image.id, order, ...spot })) });
      }
    }
  }

  await prisma.drawing.create({
    data: {
      projectId: project.id,
      category: "Architectural",
      subCategory: "Floor Plans",
      name: "Furniture Layout Plan",
      drawingNumber: "A-101",
      revision: "R02",
      fileUrl: file("furniture-layout-A-101.pdf"),
      fileType: "pdf",
      fileSize: 256688,
      order: 0,
    },
  });

  await prisma.document.create({
    data: {
      projectId: project.id,
      category: "Presentations",
      title: "Render Album — Hotel Apartment 16",
      version: "v1",
      fileUrl: file("render-album.pdf"),
      fileType: "pdf",
      fileSize: 2_020_749,
      order: 0,
    },
  });

  for (const [i, item] of boq.entries()) await prisma.boqItem.create({ data: { projectId: project.id, ...item, order: i } });
  for (const [i, { image, ...item }] of materials.entries()) {
    await prisma.material.create({ data: { projectId: project.id, imageUrl: file(image), ...item, order: i } });
  }
  for (const [i, { image, ...item }] of furniture.entries()) {
    await prisma.furnitureItem.create({ data: { projectId: project.id, imageUrl: file(image), ...item, order: i } });
  }
  for (const [i, item] of pricing.entries()) await prisma.pricingItem.create({ data: { projectId: project.id, ...item, order: i } });

  await prisma.approval.create({
    data: {
      projectId: project.id,
      itemLabel: "Living Room Design",
      status: "APPROVED",
      clientName: "Ahmad Al-Fulan",
      note: "Looks great, approved as is.",
      respondedAt: new Date(Date.now() - 6 * 24 * 60 * 60 * 1000),
      order: 0,
    },
  });
  await prisma.approval.create({
    data: {
      projectId: project.id,
      itemLabel: "Kitchen Design",
      status: "CHANGES_REQUESTED",
      clientName: "Ahmad Al-Fulan",
      note: "Please make the countertop a warmer, lighter tone.",
      respondedAt: new Date(Date.now() - 4 * 24 * 60 * 60 * 1000),
      order: 1,
    },
  });
  for (const [i, itemLabel] of ["Bedroom Design", "Bathroom Design", "Entrance & Dining Design"].entries()) {
    await prisma.approval.create({ data: { projectId: project.id, itemLabel, status: "PENDING", order: 2 + i } });
  }

  await prisma.comment.create({
    data: {
      projectId: project.id,
      authorName: "Ahmad Al-Fulan",
      authorType: "CLIENT",
      message: "Can we make the kitchen counter a warmer tone?",
      refLabel: "Kitchen Render",
      status: "OPEN",
    },
  });
  await prisma.comment.create({
    data: {
      projectId: project.id,
      authorName: "NEON Team",
      authorType: "ADMIN",
      message: "Noted. We'll share two warmer marble options by Thursday.",
      refLabel: "Kitchen Render",
      status: "RESOLVED",
    },
  });

  console.log(`${existing ? "Refreshed" : "Created"} the App Review demo project on ${host}.`);
  console.log(`Client link: /p/${project.token}`);
  console.log(`App code:    ${formatCode(project.accessCode!)}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
