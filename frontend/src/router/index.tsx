import { createBrowserRouter } from 'react-router-dom';
import { MainLayout } from '../components/layout/MainLayout';
import { Home } from '../pages/Home';
import { Play } from '../pages/Play';
import { Leaderboard } from '../pages/Leaderboard';
import { Chat } from '../pages/Chat';
import { Profile } from '../pages/Profile';
import { PublicProfile } from '../pages/PublicProfile';
import { Friends } from '../pages/Friends';
import { Settings } from '../pages/Settings';
import { Login } from '../pages/Login';
import { Register } from '../pages/Register';
import { VerifyEmail } from '../pages/VerifyEmail';
import { ForgotPassword } from '../pages/ForgotPassword';
import { ResetPassword } from '../pages/ResetPassword';
import { Legal } from '../pages/Legal';
import { NotFound } from '../pages/NotFound';

export const router = createBrowserRouter([
  {
    path: '/',
    element: <MainLayout />,
    children: [
      {
        index: true,
        element: <Home />,
      },
      {
        path: 'play',
        element: <Play />,
      },
      {
        path: 'leaderboard',
        element: <Leaderboard />,
      },
      {
        path: 'chat',
        element: <Chat />,
      },
      {
        path: 'profile',
        element: <Profile />,
      },
      {
        path: 'profile/:id',
        element: <PublicProfile />,
      },
      {
        path: 'friends',
        element: <Friends />,
      },
      {
        path: 'settings',
        element: <Settings />,
      },
      {
        path: 'login',
        element: <Login />,
      },
      {
        path: 'register',
        element: <Register />,
      },
      {
        path: 'verify-email',
        element: <VerifyEmail />,
      },
      {
        path: 'forgot-password',
        element: <ForgotPassword />,
      },
      {
        path: 'reset-password',
        element: <ResetPassword />,
      },
      {
        path: 'legal',
        element: <Legal />,
      },
      {
        path: 'mentions-legales',
        element: <Legal />,
      },
      {
        path: 'privacy',
        element: <Legal />,
      },
      {
        path: 'terms',
        element: <Legal />,
      },
      {
        path: '*',
        element: <NotFound />,
      },
    ],
  },
]);
