// Every interface icon comes from here: Hugeicons (free set), under the names the screens use. To add one, pick it
// by its drawing, not its name (Hugeicons' PanelLeftClose points right), and export it below.
// Brand logos are not icons: they are Simple Icons (brands.tsx). Illustrations are in graphics.tsx.
import {
  Alert02Icon,
  AlertCircleIcon,
  ArrowDown01Icon,
  ArrowDown02Icon,
  ArrowLeft02Icon,
  ArrowRight01Icon,
  ArrowRight02Icon,
  BookBookmark01Icon,
  Cancel01Icon,
  CheckListIcon,
  CodeSquareIcon,
  CommandLineIcon,
  ComputerIcon,
  Copy01Icon,
  Delete02Icon,
  File01Icon,
  Folder01Icon,
  FolderAddIcon,
  FolderOpenIcon,
  FolderRemoveIcon,
  FolderSearchIcon,
  GitBranchIcon,
  Heading01Icon,
  Heading02Icon,
  Heading03Icon,
  Idea01Icon,
  InformationCircleIcon,
  LeftToRightBlockQuoteIcon,
  LeftToRightListBulletIcon,
  LeftToRightListNumberIcon,
  Link01Icon,
  LinkSquare02Icon,
  Loading03Icon,
  Moon02Icon,
  MoreHorizontalIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  ParagraphIcon,
  PencilEdit02Icon,
  PlusSignIcon,
  RefreshIcon,
  Search01Icon,
  Settings02Icon,
  SourceCodeIcon,
  Sun03Icon,
  TextBoldIcon,
  TextItalicIcon,
  TextStrikethroughIcon,
  TextUnderlineIcon,
  Tick02Icon,
  Undo02Icon,
  Unlink02Icon,
  ViewIcon,
  ViewOffSlashIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import type { JSX, SVGProps } from 'react';

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'ref'> {
  size?: number | string;
  strokeWidth?: number;
}

export type IconComponent = (props: IconProps) => JSX.Element;

function icon(svg: IconSvgElement, name: string): IconComponent {
  // Decorative by default: the button or label around it carries the name.
  const Icon = ({ size = 24, strokeWidth = 1.5, ...rest }: IconProps) => (
    <HugeiconsIcon icon={svg} size={size} strokeWidth={strokeWidth} aria-hidden {...rest} />
  );
  Icon.displayName = name;
  return Icon;
}

// prettier-ignore
export const
  ArrowDown = icon(ArrowDown02Icon, 'ArrowDown'),
  ArrowLeft = icon(ArrowLeft02Icon, 'ArrowLeft'),
  ArrowRight = icon(ArrowRight02Icon, 'ArrowRight'),
  Bold = icon(TextBoldIcon, 'Bold'),
  BookMarked = icon(BookBookmark01Icon, 'BookMarked'),
  Check = icon(Tick02Icon, 'Check'),
  ChevronDown = icon(ArrowDown01Icon, 'ChevronDown'),
  ChevronRight = icon(ArrowRight01Icon, 'ChevronRight'),
  CircleAlert = icon(AlertCircleIcon, 'CircleAlert'),
  Code = icon(SourceCodeIcon, 'Code'),
  Copy = icon(Copy01Icon, 'Copy'),
  ExternalLink = icon(LinkSquare02Icon, 'ExternalLink'),
  Eye = icon(ViewIcon, 'Eye'),
  EyeOff = icon(ViewOffSlashIcon, 'EyeOff'),
  FileText = icon(File01Icon, 'FileText'),
  Folder = icon(Folder01Icon, 'Folder'),
  FolderOpen = icon(FolderOpenIcon, 'FolderOpen'),
  FolderPlus = icon(FolderAddIcon, 'FolderPlus'),
  FolderSearch = icon(FolderSearchIcon, 'FolderSearch'),
  FolderX = icon(FolderRemoveIcon, 'FolderX'),
  GitBranch = icon(GitBranchIcon, 'GitBranch'),
  Heading1 = icon(Heading01Icon, 'Heading1'),
  Heading2 = icon(Heading02Icon, 'Heading2'),
  Heading3 = icon(Heading03Icon, 'Heading3'),
  Info = icon(InformationCircleIcon, 'Info'),
  Italic = icon(TextItalicIcon, 'Italic'),
  Lightbulb = icon(Idea01Icon, 'Lightbulb'),
  Link = icon(Link01Icon, 'Link'),
  List = icon(LeftToRightListBulletIcon, 'List'),
  ListChecks = icon(CheckListIcon, 'ListChecks'),
  ListOrdered = icon(LeftToRightListNumberIcon, 'ListOrdered'),
  Loader2 = icon(Loading03Icon, 'Loader2'),
  Monitor = icon(ComputerIcon, 'Monitor'),
  Moon = icon(Moon02Icon, 'Moon'),
  MoreHorizontal = icon(MoreHorizontalIcon, 'MoreHorizontal'),
  /** Hides the sidebar: the drawing with the arrow pointing left (Hugeicons calls it "open"). */
  PanelLeftClose = icon(PanelLeftOpenIcon, 'PanelLeftClose'),
  /** Shows the sidebar: the arrow points right. */
  PanelLeftOpen = icon(PanelLeftCloseIcon, 'PanelLeftOpen'),
  Pencil = icon(PencilEdit02Icon, 'Pencil'),
  Pilcrow = icon(ParagraphIcon, 'Pilcrow'),
  Plus = icon(PlusSignIcon, 'Plus'),
  RefreshCw = icon(RefreshIcon, 'RefreshCw'),
  RotateCcw = icon(Undo02Icon, 'RotateCcw'),
  Search = icon(Search01Icon, 'Search'),
  Settings = icon(Settings02Icon, 'Settings'),
  SquareArrowOutUpRight = icon(LinkSquare02Icon, 'SquareArrowOutUpRight'),
  SquareCode = icon(CodeSquareIcon, 'SquareCode'),
  Strikethrough = icon(TextStrikethroughIcon, 'Strikethrough'),
  Sun = icon(Sun03Icon, 'Sun'),
  Terminal = icon(CommandLineIcon, 'Terminal'),
  TextQuote = icon(LeftToRightBlockQuoteIcon, 'TextQuote'),
  Trash2 = icon(Delete02Icon, 'Trash2'),
  TriangleAlert = icon(Alert02Icon, 'TriangleAlert'),
  Underline = icon(TextUnderlineIcon, 'Underline'),
  Unlink = icon(Unlink02Icon, 'Unlink'),
  X = icon(Cancel01Icon, 'X');
