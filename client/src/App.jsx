import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import { FullPageLoader } from "./components/LoadingSpinner";
import { AppUpdater } from "./components/AppUpdater";   // keeps the saved app up to date
import { afterLogin } from "./utils/afterLogin";

// Pages
import LoginPage from "./pages/LoginPage";
import LandingPage from "./pages/LandingPage";
import ProfilePage from "./pages/ProfilePage";
import AdminPage from "./pages/AdminPage";
import WelcomePage from "./pages/WelcomePage";
import PlayTogetherPage from "./pages/PlayTogetherPage";
import TablePage from "./pages/TablePage";

// Games
import TriviaGame from "./games/trivia/TriviaGame";
import SolitaireGame from "./games/solitaire/SolitaireGame";
import SpiderGame from "./games/solitaire/SpiderGame";
import FreeCellGame from "./games/solitaire/FreeCellGame";
import PyramidGame from "./games/solitaire/PyramidGame";
import TriPeaksGame from "./games/solitaire/TriPeaksGame";
import HeartsGame from "./games/hearts/HeartsGame";
import SpadesGame from "./games/spades/SpadesGame";
import RookGame from "./games/rook/RookGame";
import CanastaGame from "./games/canasta/CanastaGame";
import HandFootGame from "./games/handfoot/HandFootGame";
import MexicanTrainGame from "./games/train/MexicanTrainGame";
import DiceGame from "./games/dice/DiceGame";
import BridgeGame from "./games/bridge/BridgeGame";
import EuchreGame from "./games/euchre/EuchreGame";
import GinGame from "./games/gin/GinGame";
import CribbageGame from "./games/cribbage/CribbageGame";
import PinochleGame from "./games/pinochle/PinochleGame";
import CheckersGame from "./games/checkers/CheckersGame";
import BackgammonGame from "./games/backgammon/BackgammonGame";
import FiveRowGame from "./games/fiverow/FiveRowGame";
import TileRummyGame from "./games/tilerummy/TileRummyGame";
import TycoonGame from "./games/tycoon/TycoonGame";
import ChessGame from "./games/chess/ChessGame";
import ChessLessons from "./games/chess/ChessLessons";
import MtgGame from "./games/mtg/MtgGame";
import Golf6Game from "./games/golf6/Golf6Game";
import JigsawGame from "./games/jigsaw/JigsawGame";
import Match3Game from "./games/match3/Match3Game";
import MinesweeperGame from "./games/minesweeper/MinesweeperGame";
import Game2048 from "./games/g2048/Game2048";
import SudokuGame from "./games/sudoku/SudokuGame";
import DailyWordGame from "./games/dailyword/DailyWordGame";
import CrazyGame from "./games/crazy8/CrazyGame";
import TriviaNightGame from "./games/trivianight/TriviaNightGame";
import DrawGuessGame from "./games/drawguess/DrawGuessGame";
import WordTilesGame from "./games/wordtiles/WordTilesGame";
import FourRowGame from "./games/fourrow/FourRowGame";
import MemoryGame from "./games/memory/MemoryGame";
import SeaBattleGame from "./games/seabattle/SeaBattleGame";
import LiarsDiceGame from "./games/liarsdice/LiarsDiceGame";
import MahjongGame from "./games/mahjong/MahjongGame";
import NonogramGame from "./games/nonogram/NonogramGame";
import BlocksGame from "./games/blocks/BlocksGame";
import GroupsGame from "./games/groups/GroupsGame";
import CrosswordGame from "./games/crossword/CrosswordGame";
import RailsGame from "./games/rails/RailsGame";
import WordSearchGame from "./games/wordsearch/WordSearchGame";
import WordSpiesGame from "./games/wordspies/WordSpiesGame";

// Signing in takes you back to the page you were headed for (e.g. a table you were invited to)
function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <FullPageLoader text="Loading..." />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return children;
}

function PublicRoute({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <FullPageLoader text="Loading..." />;
  if (user) return <Navigate to={afterLogin(location.state)} replace />;
  return children;
}

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<PublicRoute><LoginPage /></PublicRoute>} />

      <Route path="/" element={<ProtectedRoute><LandingPage /></ProtectedRoute>} />
      <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
      <Route path="/admin" element={<ProtectedRoute><AdminPage /></ProtectedRoute>} />
      <Route path="/welcome" element={<ProtectedRoute><WelcomePage /></ProtectedRoute>} />
      <Route path="/together" element={<ProtectedRoute><PlayTogetherPage /></ProtectedRoute>} />
      <Route path="/together/:code" element={<ProtectedRoute><TablePage /></ProtectedRoute>} />

      {/* Trivia routes */}
      <Route path="/games/trivia/:category" element={<ProtectedRoute><TriviaGame /></ProtectedRoute>} />

      {/* Card games */}
      <Route path="/games/solitaire" element={<ProtectedRoute><SolitaireGame /></ProtectedRoute>} />
      <Route path="/games/spider" element={<ProtectedRoute><SpiderGame /></ProtectedRoute>} />
      <Route path="/games/freecell" element={<ProtectedRoute><FreeCellGame /></ProtectedRoute>} />
      <Route path="/games/pyramid" element={<ProtectedRoute><PyramidGame /></ProtectedRoute>} />
      <Route path="/games/tripeaks" element={<ProtectedRoute><TriPeaksGame /></ProtectedRoute>} />
      <Route path="/games/hearts" element={<ProtectedRoute><HeartsGame /></ProtectedRoute>} />
      <Route path="/games/spades" element={<ProtectedRoute><SpadesGame /></ProtectedRoute>} />
      <Route path="/games/rook" element={<ProtectedRoute><RookGame /></ProtectedRoute>} />
      <Route path="/games/canasta" element={<ProtectedRoute><CanastaGame /></ProtectedRoute>} />
      <Route path="/games/handfoot" element={<ProtectedRoute><HandFootGame /></ProtectedRoute>} />
      <Route path="/games/train" element={<ProtectedRoute><MexicanTrainGame /></ProtectedRoute>} />
      <Route path="/games/dice" element={<ProtectedRoute><DiceGame /></ProtectedRoute>} />
      <Route path="/games/bridge" element={<ProtectedRoute><BridgeGame /></ProtectedRoute>} />
      <Route path="/games/euchre" element={<ProtectedRoute><EuchreGame /></ProtectedRoute>} />
      <Route path="/games/gin" element={<ProtectedRoute><GinGame /></ProtectedRoute>} />
      <Route path="/games/cribbage" element={<ProtectedRoute><CribbageGame /></ProtectedRoute>} />
      <Route path="/games/pinochle" element={<ProtectedRoute><PinochleGame /></ProtectedRoute>} />
      <Route path="/games/crazy8" element={<ProtectedRoute><CrazyGame /></ProtectedRoute>} />
      <Route path="/games/checkers" element={<ProtectedRoute><CheckersGame /></ProtectedRoute>} />
      <Route path="/games/backgammon" element={<ProtectedRoute><BackgammonGame /></ProtectedRoute>} />
      <Route path="/games/fiverow" element={<ProtectedRoute><FiveRowGame /></ProtectedRoute>} />
      <Route path="/games/tilerummy" element={<ProtectedRoute><TileRummyGame /></ProtectedRoute>} />
      <Route path="/games/tycoon" element={<ProtectedRoute><TycoonGame /></ProtectedRoute>} />
      <Route path="/games/chess" element={<ProtectedRoute><ChessGame /></ProtectedRoute>} />
      <Route path="/games/chess/learn" element={<ProtectedRoute><ChessLessons /></ProtectedRoute>} />
      <Route path="/games/mtg" element={<ProtectedRoute><MtgGame /></ProtectedRoute>} />
      <Route path="/games/golf6" element={<ProtectedRoute><Golf6Game /></ProtectedRoute>} />

      {/* Puzzles */}
      <Route path="/games/jigsaw" element={<ProtectedRoute><JigsawGame /></ProtectedRoute>} />
      <Route path="/games/match3" element={<ProtectedRoute><Match3Game /></ProtectedRoute>} />
      <Route path="/games/minesweeper" element={<ProtectedRoute><MinesweeperGame /></ProtectedRoute>} />
      <Route path="/games/2048" element={<ProtectedRoute><Game2048 /></ProtectedRoute>} />
      <Route path="/games/sudoku" element={<ProtectedRoute><SudokuGame /></ProtectedRoute>} />
      <Route path="/games/dailyword" element={<ProtectedRoute><DailyWordGame /></ProtectedRoute>} />
      <Route path="/games/trivianight" element={<ProtectedRoute><TriviaNightGame /></ProtectedRoute>} />
      <Route path="/games/drawguess" element={<ProtectedRoute><DrawGuessGame /></ProtectedRoute>} />
      <Route path="/games/wordtiles" element={<ProtectedRoute><WordTilesGame /></ProtectedRoute>} />
      <Route path="/games/fourrow" element={<ProtectedRoute><FourRowGame /></ProtectedRoute>} />
      <Route path="/games/memory" element={<ProtectedRoute><MemoryGame /></ProtectedRoute>} />
      <Route path="/games/seabattle" element={<ProtectedRoute><SeaBattleGame /></ProtectedRoute>} />
      <Route path="/games/liarsdice" element={<ProtectedRoute><LiarsDiceGame /></ProtectedRoute>} />
      <Route path="/games/mahjong" element={<ProtectedRoute><MahjongGame /></ProtectedRoute>} />
      <Route path="/games/nonogram" element={<ProtectedRoute><NonogramGame /></ProtectedRoute>} />
      <Route path="/games/blocks" element={<ProtectedRoute><BlocksGame /></ProtectedRoute>} />
      <Route path="/games/groups" element={<ProtectedRoute><GroupsGame /></ProtectedRoute>} />
      <Route path="/games/crossword" element={<ProtectedRoute><CrosswordGame /></ProtectedRoute>} />
      <Route path="/games/rails" element={<ProtectedRoute><RailsGame /></ProtectedRoute>} />
      <Route path="/games/wordsearch" element={<ProtectedRoute><WordSearchGame /></ProtectedRoute>} />
      <Route path="/games/wordspies" element={<ProtectedRoute><WordSpiesGame /></ProtectedRoute>} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
        <AppUpdater />
      </AuthProvider>
    </BrowserRouter>
  );
}
